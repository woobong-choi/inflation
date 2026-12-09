import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, ctx, act, reject, startGame, mutate, endBoth } from './helpers.js';

const cost = (s, pid = 0) => engine.costs.advance(s, s.players[pid]);
const rich = (s) => mutate(s, (x) => { x.players[0].gold = 50; });

test('FR-15 I에서 R1/2/3 비용 4/3/2G, R3 II 진입 후 R4/5/6 III 비용 4/3/2G', () => {
  let s = startGame();
  assert.equal(cost(s), 4);
  s = endBoth(s);
  assert.equal(cost(s), 3);
  s = endBoth(s);
  assert.equal(cost(s), 2);
  s = act(rich(s), { type: 'advance', pid: 0 });
  assert.equal(s.players[0].era, 2);
  assert.equal(s.players[0].eraEnteredRound, 3);
  s = endBoth(s);
  assert.equal(cost(s), 4);
  s = endBoth(s);
  assert.equal(cost(s), 3);
  s = endBoth(s);
  assert.equal(cost(s), 2);
  s = endBoth(s);
  assert.equal(cost(s), 2, '최저 2G');
});

test('FR-15 같은 라운드 1회, 자금 부족·발견 대기·ERA IV 거부', () => {
  let s = rich(startGame());
  const t = act(s, { type: 'advance', pid: 0 });
  reject(assert, t, { type: 'advance', pid: 0 });
  reject(assert, mutate(s, (x) => { x.players[0].gold = 3; }), { type: 'advance', pid: 0 });
  reject(assert, mutate(s, (x) => { x.players[0].pendingReward = { candidates: [{ kind: 'order', id: 'loan' }] }; }), { type: 'advance', pid: 0 });
  reject(assert, mutate(s, (x) => { x.players[0].era = 4; }), { type: 'advance', pid: 0 });
  assert.equal(engine.costs.advance(s, { ...s.players[0], era: 4 }), null);
});

test('FR-16 발전 보상: 시대+1, 슬롯+1, 신규 시대 보장, 무료 갱신, 무료권 보존', () => {
  let s = mutate(rich(startGame()), (x) => { x.players[0].freeRefresh = 1; x.players[0].frozen = true; x.players[0].eraAbilityUsed = true; });
  const gold = s.players[0].gold;
  s = act(s, { type: 'advance', pid: 0 });
  const p = s.players[0];
  assert.equal(p.era, 2);
  assert.equal(p.gold, gold - 4);
  assert.equal(p.shop.length, 4);
  assert.equal(ctx.companies[p.shop[0]].era, 2, '첫 슬롯 신규 시대 보장');
  assert.equal(p.frozen, false);
  assert.equal(p.freeRefresh, 1, '일반 무료권 미소비');
  assert.equal(p.counters.refreshes, 0, '일반 갱신으로 집계하지 않음');
  assert.equal(p.eraAbilityUsed, false, '시대 능력 권한 초기화');
});

test('FR-16 신규 시대 재고 고갈 시 일반 추첨', () => {
  let s = mutate(rich(startGame()), (x) => { for (const id of ctx.companiesByEra[1]) x.pool[id] = 0; });
  s = act(s, { type: 'advance', pid: 0 });
  for (const cid of s.players[0].shop) if (cid) assert.equal(ctx.companies[cid].era, 1);
});
