import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, ctx, catalog, act, reject, startGame, mutate, endBoth, place } from './helpers.js';
import { createBot } from '../src/ai/bot.js';

const era = (cid) => ctx.companies[cid].era;

function assertConserved(state, msg = '') {
  assert.equal(engine.inventory.total(state), 174, `총량 ${msg}`);
  const by = engine.inventory.byCompany(state);
  for (const c of catalog.companies) assert.equal(by[c.id], ctx.rules.copiesByEra[c.era - 1], `${c.id} ${msg}`);
}

test('FR-08 구매·판매·동결·갱신·합성·발전 전 과정에서 재고 보존 (AI 경기 매 행동 검사)', () => {
  for (const seed of ['inv-1', 'inv-2', 'inv-3']) {
    let s = engine.createGame({ seed, candidates: [['private_equity'], ['market_maker']] });
    const bots = [createBot(catalog, { policy: 'merge' }), createBot(catalog)];
    let steps = 0;
    const seen = new Set();
    while (s.phase !== 'ended' && steps++ < 20000) {
      const pid = s.players.findIndex((p, i) => engine.legalActions(s, i).length) ;
      const legal = engine.legalActions(s, pid);
      const a = bots[pid].choose(engine.view(s, pid), legal);
      s = act(s, a);
      seen.add(a.type);
      assertConserved(s, `${seed} step ${steps} ${a.type}`);
    }
    for (const t of ['buy', 'advance', 'merge']) assert.ok(seen.has(t), `${seed}: ${t} 미발생`);
  }
});

test('FR-08 판매·동결·갱신 재고 반환', () => {
  let s = mutate(startGame(), (x) => { x.players[0].gold = 50; });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  assertConserved(s);
  s = act(s, { type: 'sell', pid: 0, zone: 'field', idx: 0 });
  s = act(s, { type: 'freeze', pid: 0 });
  s = act(s, { type: 'refresh', pid: 0 });
  s = act(s, { type: 'advance', pid: 0 });
  assertConserved(s);
  s = endBoth(s);
  assertConserved(s);
});

test('FR-09 현재 시대 이하만 등장, 소진된 시대는 제외', () => {
  let s = mutate(startGame(), (x) => { x.players[0].era = 2; x.players[0].gold = 500; });
  for (let i = 0; i < 60; i++) {
    s = act(s, { type: 'refresh', pid: 0 });
    for (const cid of s.players[0].shop) if (cid) assert.ok(era(cid) <= 2);
  }
  // 상점 예약분은 갱신 시 재고로 반환되므로 함께 비운다
  s = mutate(s, (x) => { for (const id of ctx.companiesByEra[0]) x.pool[id] = 0; x.players[0].shop = x.players[0].shop.filter((c) => c && era(c) === 2); });
  for (let i = 0; i < 20; i++) {
    s = act(s, { type: 'refresh', pid: 0 });
    for (const cid of s.players[0].shop) assert.equal(era(cid), 2);
  }
  s = mutate(s, (x) => { for (const k in x.pool) x.pool[k] = 0; x.players[0].shop = []; });
  s = act(s, { type: 'refresh', pid: 0 });
  assert.deepEqual(s.players[0].shop, [null, null, null, null]);
});

test('FR-10 빈 필드 우선 배치, 가득 차면 예비, 모두 차면 거부·무차감', () => {
  let s = mutate(startGame(), (x) => { x.players[0].gold = 100; x.players[0].shop = ['steel', 'rail', 'coal']; });
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  assert.equal(s.players[0].field[0].cid, 'rail');
  assert.equal(s.players[0].gold, 97);
  for (let i = 1; i < 5; i++) s = place(s, 0, i, 'gold');
  s = mutate(s, (x) => { x.players[0].shop = ['steel', 'rail', 'coal']; });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  assert.equal(s.players[0].bench[0].cid, 'steel');
  s = place(place(s, 0, 1, 'gold', { zone: 'bench' }), 0, 2, 'gold', { zone: 'bench' });
  s = mutate(s, (x) => { x.players[0].shop = ['steel', 'rail', 'coal']; });
  reject(assert, s, { type: 'buy', pid: 0, slot: 0 });
});

test('FR-10 대량생산 체제: 라운드 첫 산업 구매 -1G, UI 비용과 일치', () => {
  let s = mutate(startGame(), (x) => { x.players[0].perks = ['mass']; x.players[0].shop = ['gold', 'steel', 'rail']; x.players[0].gold = 20; });
  const v = engine.view(s, 0);
  assert.deepEqual(v.costs.buy, [3, 2, 2]);
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  assert.equal(s.players[0].gold, 18);
  assert.equal(engine.view(s, 0).costs.buy[2], 3);
});

test('FR-11 판매: 황금 재고 +3, 자금 +1G, 증권거래소 첫 판매 보너스', () => {
  let s = place(startGame(), 0, 0, 'steel', { golden: true });
  const pool0 = s.pool.steel;
  let t = act(s, { type: 'sell', pid: 0, zone: 'field', idx: 0 });
  assert.equal(t.pool.steel, pool0 + 3);
  assert.equal(t.players[0].gold, 6);
  assert.equal(t.players[0].field[0], null);
  s = place(place(s, 0, 1, 'exchange'), 0, 2, 'exchange', { golden: true });
  t = act(s, { type: 'sell', pid: 0, zone: 'field', idx: 0 });
  assert.equal(t.players[0].gold, 5 + 1 + 1 + 2);
  t = act(t, { type: 'sell', pid: 0, zone: 'field', idx: 1 });
  assert.equal(t.players[0].gold, 9 + 1, '두 번째 판매는 보너스 없음');
});

test('FR-12 갱신: 비용 1G, 무료권 우선, 자금 부족 거부', () => {
  let s = startGame();
  let t = act(s, { type: 'refresh', pid: 0 });
  assert.equal(t.players[0].gold, 4);
  assert.equal(t.players[0].shop.length, 3);
  t = act(mutate(s, (x) => { x.players[0].freeRefresh = 1; }), { type: 'refresh', pid: 0 });
  assert.equal(t.players[0].gold, 5);
  assert.equal(t.players[0].freeRefresh, 0);
  reject(assert, mutate(s, (x) => { x.players[0].gold = 0; }), { type: 'refresh', pid: 0 });
});

test('FR-12 투자은행 첫 갱신 최고 시대 보장', () => {
  let s = mutate(startGame(), (x) => { x.players[0].era = 3; x.players[0].refreshGuarantee = true; x.players[0].gold = 10; });
  s = act(s, { type: 'refresh', pid: 0 });
  assert.equal(era(s.players[0].shop[0]), 3);
});

test('FR-13 동결: 다음 라운드 동일 카드·빈 슬롯 유지, 플래그 해제', () => {
  let s = mutate(startGame(), (x) => { x.players[0].counters.refillUsed = true; });
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  assert.equal(s.players[0].shop[1], null);
  s = act(s, { type: 'freeze', pid: 0 });
  const shop = s.players[0].shop.slice();
  s = endBoth(s);
  assert.deepEqual(s.players[0].shop, shop);
  assert.equal(s.players[0].frozen, false);
  const other = s.players[1].shop;
  assert.equal(other.length, 3);
});

test('FR-13 수동 갱신·발전은 즉시 동결 해제', () => {
  let s = mutate(startGame(), (x) => { x.players[0].gold = 20; });
  s = act(s, { type: 'freeze', pid: 0 });
  assert.equal(act(s, { type: 'refresh', pid: 0 }).players[0].frozen, false);
  assert.equal(act(s, { type: 'advance', pid: 0 }).players[0].frozen, false);
});

test('FR-14 첫 구매만 자동 보충, 실패 구매는 기회 미소비, 다음 라운드 리셋', () => {
  let s = mutate(startGame(), (x) => { x.players[0].gold = 2; });
  reject(assert, s, { type: 'buy', pid: 0, slot: 0 });
  s = mutate(s, (x) => { x.players[0].gold = 20; });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  assert.notEqual(s.players[0].shop[0], null, '첫 구매 슬롯 보충');
  assert.equal(s.players[0].counters.purchases, 1, '보충은 구매로 집계하지 않음');
  assert.equal(s.players[0].counters.refreshes, 0, '보충은 갱신으로 집계하지 않음');
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  assert.equal(s.players[0].shop[1], null, '두 번째 구매는 보충 없음');
  s = endBoth(s);
  s = act(s, { type: 'buy', pid: 0, slot: 2 });
  assert.notEqual(s.players[0].shop[2], null, '다음 라운드 리셋');
});

test('FR-14 재고 고갈 시 빈 슬롯 및 기회 소비, 동결 유지', () => {
  let s = mutate(startGame(), (x) => { for (const k in x.pool) x.pool[k] = 0; x.players[0].shop[1] = null; x.players[0].shop[2] = null; });
  s = act(s, { type: 'freeze', pid: 0 });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  assert.equal(s.players[0].shop[0], null);
  assert.equal(s.players[0].counters.refillUsed, true);
  assert.equal(s.players[0].frozen, true);
});

test('FR-10 대량생산 체제: 강화 획득 전 산업 구매도 라운드 첫 산업 구매로 집계', () => {
  let s = mutate(startGame(), (x) => { x.players[0].gold = 20; x.players[0].shop = ['steel', 'rail', 'coal']; });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  s = mutate(s, (x) => { x.players[0].perks = ['mass']; x.players[0].shop = ['steel', 'rail', 'coal']; });
  assert.deepEqual(engine.view(s, 0).costs.buy, [3, 3, 3]);
});
