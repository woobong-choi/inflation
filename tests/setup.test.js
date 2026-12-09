import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, ctx, act, reject, startGame, mutate, endBoth, place } from './helpers.js';
import { baseGold } from '../src/engine/state.js';
import { playAiGame } from '../src/ai/bot.js';

test('FR-01 신규 경기 초기값과 후보', () => {
  const s0 = engine.createGame({ seed: 'fr01' });
  assert.equal(s0.phase, 'select');
  for (const p of s0.players) {
    assert.equal(p.candidates.length, 3);
    assert.equal(new Set(p.candidates).size, 3);
    assert.equal(p.life, 75);
    assert.equal(p.era, 1);
    assert.deepEqual(p.field, [null, null, null, null, null]);
    assert.deepEqual(p.bench, [null, null, null]);
  }
  const s = startGame(['mint', 'mint']); // 같은 캐릭터 허용
  assert.equal(s.phase, 'invest');
  assert.equal(s.round, 1);
  assert.equal(s.base.current, 0);
  for (const p of s.players) {
    assert.equal(p.gold, 5);
    assert.equal(p.shop.length, 3);
    assert.equal(p.character, 'mint');
  }
});

test('FR-02 동일 시드·행동은 같은 결과, 기록 재생 일치', () => {
  const a = playAiGame(engine, { seed: 'det-1', characters: ['venture', 'hedge_fund'] });
  const b = playAiGame(engine, { seed: 'det-1', characters: ['venture', 'hedge_fund'] });
  assert.deepEqual(a, b);
  const replayed = engine.replay(engine.exportRecord(a));
  assert.deepEqual(replayed, a);
  const c = playAiGame(engine, { seed: 'det-2', characters: ['venture', 'hedge_fund'] });
  assert.notDeepEqual(c.history, a.history);
});

test('FR-02 경기 인스턴스 간 상태 비공유', () => {
  const s1 = startGame();
  const s2 = startGame();
  const s1b = act(s1, { type: 'buy', pid: 0, slot: 0 });
  assert.deepEqual(s1, s2, 'apply가 원본을 변경함');
  assert.notDeepEqual(s1b, s1);
});

test('FR-03 실패한 행동은 자금·재고·난수·카운터를 바꾸지 않는다', () => {
  let s = startGame();
  reject(assert, engine.createGame({ seed: 'x' }), { type: 'buy', pid: 0, slot: 0 }); // 단계 위반
  reject(assert, mutate(s, (x) => { x.players[0].gold = 2; }), { type: 'buy', pid: 0, slot: 0 }); // 자금 부족
  reject(assert, mutate(s, (x) => { x.players[0].shop[0] = null; }), { type: 'buy', pid: 0, slot: 0 }); // 빈 슬롯
  reject(assert, s, { type: 'buy', pid: 0, slot: 9 });
  reject(assert, s, { type: 'merge', pid: 0, cid: 'steel' });
  reject(assert, s, { type: 'nope', pid: 0 });
  reject(assert, s, { type: 'buy', pid: 2, slot: 0 });
  s = act(s, { type: 'endInvest', pid: 0 });
  reject(assert, s, { type: 'endInvest', pid: 0 }); // 중복 실행
  reject(assert, s, { type: 'buy', pid: 0, slot: 0 }); // 확정 후 투자 금지
});

test('FR-05 기본 자금 G(r)=min(10,4+r), 12R 합계 105G', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((r) => baseGold(ctx, r)), [5, 6, 7, 8, 9, 10, 10]);
  let sum = 0;
  for (let r = 1; r <= 12; r++) sum += baseGold(ctx, r);
  assert.equal(sum, 105);
});

test('FR-05/06 이월 최대 3G, 다음 라운드 시작에 한 번만 지급', () => {
  let s = startGame(['insurer', 'insurer']);
  assert.equal(s.players[0].gold, 5);
  s = endBoth(s);
  assert.equal(s.round, 2);
  assert.equal(s.players[0].gold, 3 + 6); // 잔액 5 → 이월 3
  s = mutate(s, (x) => { x.players[0].gold = 1; });
  s = endBoth(s);
  assert.equal(s.players[0].gold, 1 + 7);
});

test('FR-06 무료 갱신권은 라운드 내에만 사용, 미사용분 소멸', () => {
  let s = mutate(startGame(), (x) => { x.players[0].freeRefresh = 2; });
  s = act(s, { type: 'refresh', pid: 0 });
  assert.equal(s.players[0].freeRefresh, 1);
  assert.equal(s.players[0].gold, 5);
  s = endBoth(s);
  assert.equal(s.players[0].freeRefresh, 0);
});

test('FR-07 위험 투자 누적 비용 2/3/5, 한도·파산 거부', () => {
  let s = startGame(['insurer', 'insurer']);
  const life0 = s.players[0].life;
  let t = act(s, { type: 'risk', pid: 0, amount: 1 });
  assert.equal(life0 - t.players[0].life, 2);
  t = act(t, { type: 'risk', pid: 0, amount: 1 });
  assert.equal(life0 - t.players[0].life, 3);
  t = act(t, { type: 'risk', pid: 0, amount: 1 });
  assert.equal(life0 - t.players[0].life, 5);
  assert.equal(t.players[0].gold, 5 + 3);
  reject(assert, t, { type: 'risk', pid: 0, amount: 1 });
  const bulk = act(s, { type: 'risk', pid: 0, amount: 3 });
  assert.equal(life0 - bulk.players[0].life, 5);
  const two = act(act(s, { type: 'risk', pid: 0, amount: 2 }), { type: 'risk', pid: 0, amount: 1 });
  assert.equal(life0 - two.players[0].life, 5);
  reject(assert, mutate(s, (x) => { x.players[0].life = 2; }), { type: 'risk', pid: 0, amount: 1 });
});

test('FR-07 헤지펀드 첫 1G 비용 1 감소', () => {
  const s = startGame(['hedge_fund', 'insurer']);
  const t = act(s, { type: 'risk', pid: 0, amount: 3 });
  assert.equal(s.players[0].life - t.players[0].life, 4);
});

test('FR-03 정수가 아닌 인덱스는 거부 (재고·보상·검토 권한 보존)', () => {
  let s = place(startGame(['credit_rater', 'insurer']), 0, 0, 'coal');
  reject(assert, s, { type: 'move', pid: 0, from: { zone: 'field', idx: 0 }, to: { zone: 'field', idx: 0.5 } });
  reject(assert, s, { type: 'buy', pid: 0, slot: 0.5 });
  reject(assert, s, { type: 'sell', pid: 0, zone: 'field', idx: '0' });
  const full = mutate(s, (x) => { x.players[0].orders = ['loan', 'loan', 'loan']; x.players[0].pendingReward = { candidates: [{ kind: 'order', id: 'acquire' }] }; });
  reject(assert, full, { type: 'chooseReward', pid: 0, index: 0, replace: 0.5 });
  reject(assert, full, { type: 'chooseReward', pid: 0, index: 0.5, replace: 0 });
  const rv = act(act(s, { type: 'endInvest', pid: 0 }), { type: 'endInvest', pid: 1 });
  assert.equal(rv.phase, 'review');
  reject(assert, rv, { type: 'reviewPeek', pid: 0, markets: [0.5] });
});
