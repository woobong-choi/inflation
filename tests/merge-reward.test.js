import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, ctx, act, reject, startGame, mutate, place } from './helpers.js';

const powers = (s) => engine.preview.round(s).powers;
const src = (row, name) => row.supportSrc.filter((x) => x.src === name).reduce((n, x) => n + x.v, 0);

test('FR-18 배치 이동·교환, 예비 기업 효과 미발동, 빈칸은 인접 단절', () => {
  let s = place(place(startGame(['mint', 'mint']), 0, 0, 'rail'), 0, 2, 'steel');
  let p = powers(s)[0];
  assert.equal(p[2].support, 0, '빈칸이 인접을 끊음');
  s = act(s, { type: 'move', pid: 0, from: { zone: 'field', idx: 0 }, to: { zone: 'field', idx: 1 } });
  assert.equal(s.players[0].field[0], null);
  assert.equal(powers(s)[0][2].support, 1);
  s = place(s, 0, 0, 'coal', { zone: 'bench' });
  s = act(s, { type: 'move', pid: 0, from: { zone: 'bench', idx: 0 }, to: { zone: 'field', idx: 2 } });
  assert.equal(s.players[0].field[2].cid, 'coal');
  assert.equal(s.players[0].bench[0].cid, 'steel', '교환');
  // 예비의 금광은 물가 방어에 반영되지 않음
  const g = place(startGame(['mint', 'mint']), 0, 0, 'gold', { zone: 'bench' });
  assert.equal(engine.preview.round(g).players[0].priceDef.length, 0);
  // 끝과 끝은 연결되지 않음
  const e = place(place(startGame(['mint', 'mint']), 0, 0, 'steel'), 0, 4, 'steel');
  assert.equal(powers(e)[0][0].support + powers(e)[0][4].support, 0);
});

test('FR-19 제철소 3장(성장 0/1/2) 합성 → 기본 6·성장 3·오른쪽 산업 +4, 재고 불변', () => {
  let s = startGame(['mint', 'mint']);
  s = place(s, 0, 0, 'steel', { growth: 0 });
  s = place(s, 0, 1, 'rail');
  s = place(s, 0, 0, 'steel', { growth: 1, zone: 'bench' });
  s = place(s, 0, 1, 'steel', { growth: 2, zone: 'bench' });
  const inv = engine.inventory.total(s);
  s = act(s, { type: 'merge', pid: 0, cid: 'steel' });
  const p = s.players[0];
  assert.deepEqual({ cid: p.field[0].cid, golden: p.field[0].golden, growth: p.field[0].growth }, { cid: 'steel', golden: true, growth: 3 });
  assert.equal(p.bench[0], null);
  assert.equal(p.bench[1], null);
  assert.equal(engine.inventory.total(s), inv);
  const row = powers(s)[0];
  assert.equal(row[0].base, 6);
  assert.equal(src(row[1], 'steel'), 4);
  assert.ok(p.pendingReward, '합성 후 보상 발견');
});

test('FR-19 4장 이상이면 필드 우선·왼쪽 우선 3장, 황금 재료 불가', () => {
  let s = startGame(['mint', 'mint']);
  s = place(s, 0, 0, 'steel', { zone: 'bench' });
  s = place(s, 0, 3, 'steel');
  s = place(s, 0, 1, 'steel');
  s = place(s, 0, 4, 'steel');
  s = act(s, { type: 'merge', pid: 0, cid: 'steel' });
  const p = s.players[0];
  assert.equal(p.field[1].golden, true);
  assert.equal(p.field[3], null);
  assert.equal(p.field[4], null);
  assert.equal(p.bench[0].golden, false, '예비 카드는 남음');
  let g = startGame(['mint', 'mint']);
  g = place(place(place(g, 0, 0, 'steel', { golden: true }), 0, 1, 'steel'), 0, 2, 'steel');
  reject(assert, g, { type: 'merge', pid: 0, cid: 'steel' });
});

test('FR-20 황금 보험사 방어 -4 (1회), AI 기업 최대 +8 유지', () => {
  let s = startGame(['mint', 'mint']);
  s = place(place(place(s, 0, 0, 'gold'), 0, 1, 'insurance', { golden: true }), 0, 2, 'gold');
  s = place(place(s, 1, 0, 'oil', { growth: 10 }), 1, 2, 'oil', { growth: 10 });
  const pc = engine.preview.round(s).players[0];
  assert.deepEqual(pc.combatDef, [{ src: 'insurance', v: 4 }]);
  let a = startGame(['mint', 'mint']);
  a = place(place(place(a, 0, 0, 'gold', { growth: 10 }), 0, 1, 'ai', { golden: true }), 0, 2, 'gold', { growth: 10 });
  assert.equal(src(powers(a)[0][1], 'ai'), 8);
  let n = startGame(['mint', 'mint']);
  n = place(place(place(n, 0, 0, 'gold', { growth: 3 }), 0, 1, 'ai'), 0, 2, 'gold', { growth: 4 });
  assert.equal(src(powers(n)[0][1], 'ai'), 3, 'floor(7/2)');
});

test('FR-20 합성 보상은 1회만 생성', () => {
  let s = startGame(['mint', 'mint']);
  for (let i = 0; i < 3; i++) s = place(s, 0, i, 'coal');
  s = act(s, { type: 'merge', pid: 0, cid: 'coal' });
  reject(assert, s, { type: 'merge', pid: 0, cid: 'coal' });
  assert.equal(s.players[0].pendingReward.candidates.length, 3);
});

function mergeAt(chars, mod) {
  let s = mutate(startGame(chars), mod);
  for (let i = 0; i < 3; i++) s = place(s, 0, i, 'coal');
  return act(s, { type: 'merge', pid: 0, cid: 'coal' });
}

test('FR-21 보상 후보: 중복 없음, 시대 제한, 주문·강화 각 1종 이상, 재현성', () => {
  for (const seed of ['r1', 'r2', 'r3', 'r4', 'r5']) {
    let s = engine.createGame({ seed, candidates: [['mint'], ['mint']] });
    s = act(act(s, { type: 'selectCharacter', pid: 0, characterId: 'mint' }), { type: 'selectCharacter', pid: 1, characterId: 'mint' });
    s = mutate(s, (x) => { x.players[0].era = 2; });
    for (let i = 0; i < 3; i++) s = place(s, 0, i, 'coal');
    const t = act(s, { type: 'merge', pid: 0, cid: 'coal' });
    const c = t.players[0].pendingReward.candidates;
    assert.equal(new Set(c.map((x) => `${x.kind}:${x.id}`)).size, 3);
    assert.ok(c.some((x) => x.kind === 'order') && c.some((x) => x.kind === 'perk'));
    for (const x of c) assert.equal((x.kind === 'order' ? ctx.orders : ctx.perks)[x.id].era, 2, '현재 시대 우선');
    const again = act(s, { type: 'merge', pid: 0, cid: 'coal' });
    assert.deepEqual(again.players[0].pendingReward, t.players[0].pendingReward);
  }
});

test('FR-21 보유 강화 제외, 부족 시 이전 시대 보충, 사모펀드 ERA IV 4장', () => {
  const s = mergeAt(['mint', 'mint'], (x) => { x.players[0].perks = ['scale', 'gold_standard', 'compound']; });
  const c = s.players[0].pendingReward.candidates;
  assert.ok(c.some((x) => x.id === 'reinvest'), '유일한 미보유 강화 포함');
  const pe = mergeAt(['private_equity', 'mint'], (x) => { x.players[0].era = 4; });
  assert.equal(pe.players[0].pendingReward.candidates.length, 4);
});

test('FR-22 발견 중 다른 투자 금지, 가득 찬 보관함 교체·포기', () => {
  let s = mutate(startGame(), (x) => {
    x.players[0].orders = ['loan', 'loan', 'convert'];
    x.players[0].pendingReward = { candidates: [{ kind: 'order', id: 'acquire' }, { kind: 'perk', id: 'scale' }] };
  });
  reject(assert, s, { type: 'buy', pid: 0, slot: 0 });
  reject(assert, s, { type: 'endInvest', pid: 0 });
  reject(assert, s, { type: 'chooseReward', pid: 0, index: 0 });
  const t = act(s, { type: 'chooseReward', pid: 0, index: 0, replace: 1 });
  assert.deepEqual(t.players[0].orders, ['loan', 'acquire', 'convert']);
  assert.equal(t.players[0].pendingReward, null);
  act(t, { type: 'buy', pid: 0, slot: 0 }); // 투자 복귀
  const k = act(s, { type: 'skipReward', pid: 0 });
  assert.deepEqual(k.players[0].orders, ['loan', 'loan', 'convert']);
  const pk = act(s, { type: 'chooseReward', pid: 0, index: 1 });
  assert.deepEqual(pk.players[0].perks, ['scale']);
});

test('FR-23 주문: 라운드당 1장, 잘못된 대상은 미소모, 즉시·결산 효과 구분', () => {
  let s = place(mutate(startGame(['mint', 'mint']), (x) => { x.players[0].orders = ['loan', 'acquire', 'convert']; }), 0, 0, 'coal');
  reject(assert, s, { type: 'useOrder', pid: 0, slot: 1, target: 3 });
  let t = act(s, { type: 'useOrder', pid: 0, slot: 0 });
  assert.equal(t.players[0].gold, 8);
  assert.deepEqual(t.players[0].orders, ['acquire', 'convert']);
  reject(assert, t, { type: 'useOrder', pid: 0, slot: 0, target: 0 });
  t = act(s, { type: 'useOrder', pid: 0, slot: 1, target: 0 });
  assert.equal(t.players[0].field[0].growth, 3);
  t = act(s, { type: 'useOrder', pid: 0, slot: 2 });
  assert.equal(t.players[0].roundFx.priceDef, 3);
  assert.equal(t.players[0].roundFx.tempPressure, -2);
  assert.equal(engine.preview.economy(t).P, -2);
});

test('FR-23 주문 결산 예약 효과는 해당 라운드에만 적용', () => {
  let s = place(mutate(startGame(['mint', 'mint']), (x) => { x.players[0].era = 3; x.players[0].orders = ['shock']; }), 0, 0, 'gold');
  s = act(s, { type: 'useOrder', pid: 0, slot: 0 });
  assert.equal(src(powers(s)[0][0], 'order'), 3);
  s = act(act(s, { type: 'endInvest', pid: 0 }), { type: 'endInvest', pid: 1 });
  assert.equal(s.round, 2);
  assert.equal(src(powers(s)[0][0], 'order'), 0);
  assert.equal(s.players[0].roundFx.sectorBonus.commodity, 0);
});

test('FR-24 강화 교체 시 미래 효과만 제거, 과거 성장 유지', () => {
  let s = mutate(startGame(['mint', 'mint']), (x) => {
    x.players[0].perks = ['compound', 'gold_standard', 'scale', 'reinvest'];
    x.players[0].gold = 20;
  });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  assert.equal(s.players[0].field[0].growth, 1);
  assert.equal(engine.preview.pressure(s.players[0]), -1);
  s = mutate(s, (x) => { x.players[0].pendingReward = { candidates: [{ kind: 'perk', id: 'expansion' }] }; });
  reject(assert, s, { type: 'chooseReward', pid: 0, index: 0 });
  s = act(s, { type: 'chooseReward', pid: 0, index: 0, replace: 1 });
  assert.deepEqual(s.players[0].perks, ['compound', 'expansion', 'scale', 'reinvest']);
  assert.equal(engine.preview.pressure(s.players[0]), 1);
  assert.equal(s.players[0].field[0].growth, 1);
});
