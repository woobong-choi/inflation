import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, ctx, act, reject, startGame, mutate, place, endBoth } from './helpers.js';

const calc = (s) => engine.preview.round(s);
const srcOf = (row, name) => row.supportSrc.filter((x) => x.src === name).reduce((n, x) => n + x.v, 0);

test('FR-34 조폐국: 시대당 1회, 발전 시 새 권한으로 초기화(중첩 없음)', () => {
  let s = mutate(startGame(['mint', 'insurer']), (x) => { x.players[0].gold = 10; });
  s = act(s, { type: 'useAbility', pid: 0 });
  assert.equal(s.players[0].gold, 12);
  assert.equal(s.players[0].roundFx.commonPrice, 1);
  assert.equal(engine.preview.economy(s).I, 2);
  reject(assert, s, { type: 'useAbility', pid: 0 });
  s = endBoth(s);
  reject(assert, s, { type: 'useAbility', pid: 0 });
  s = act(s, { type: 'advance', pid: 0 });
  const g = s.players[0].gold;
  s = act(s, { type: 'useAbility', pid: 0 });
  assert.equal(s.players[0].gold, g + 3);
  assert.equal(s.players[0].roundFx.commonPrice, 2);
});

test('FR-34 미사용 권한은 다음 시대로 중첩되지 않음 (공매도 펀드)', () => {
  let s = mutate(startGame(['short_fund', 'insurer']), (x) => { x.players[0].gold = 10; });
  s = act(s, { type: 'advance', pid: 0 });
  s = act(s, { type: 'useAbility', pid: 0 });
  assert.deepEqual(s.players[0].roundFx.strongestHits, [4]);
  reject(assert, s, { type: 'useAbility', pid: 0 });
  reject(assert, startGame(['insurer', 'insurer']), { type: 'useAbility', pid: 0 });
});

test('FR-34 상업은행: ERA I 2G 이월 시 다음 +1G', () => {
  let s = endBoth(startGame(['commercial_bank', 'insurer']));
  assert.equal(s.players[0].gold, 3 + 1 + 6);
  s = endBoth(mutate(startGame(['commercial_bank', 'insurer']), (x) => { x.players[0].gold = 1; }));
  assert.equal(s.players[0].gold, 1 + 6);
  s = endBoth(mutate(startGame(['commercial_bank', 'insurer']), (x) => { x.players[0].era = 3; }));
  assert.equal(s.players[0].gold, 3 + 2 + 6);
});

test('FR-34 마켓메이커: ERA I 짝수 라운드 첫 갱신 무료, III 무료 첫 갱신 최고 시대 보장, IV 첫 판매 +1G', () => {
  let s = startGame(['market_maker', 'insurer']);
  assert.equal(engine.view(s, 0).costs.refresh, 1);
  s = endBoth(s);
  let t = act(s, { type: 'refresh', pid: 0 });
  assert.equal(t.players[0].gold, s.players[0].gold);
  t = act(t, { type: 'refresh', pid: 0 });
  assert.equal(t.players[0].gold, s.players[0].gold - 1);
  const g = act(mutate(startGame(['market_maker', 'insurer']), (x) => { x.players[0].era = 3; }), { type: 'refresh', pid: 0 });
  assert.equal(ctx.companies[g.players[0].shop[0]].era, 3);
  let m = place(mutate(startGame(['market_maker', 'insurer']), (x) => { x.players[0].era = 4; }), 0, 0, 'coal');
  m = act(m, { type: 'sell', pid: 0, zone: 'field', idx: 0 });
  assert.equal(m.players[0].gold, 5 + 1 + 1);
});

test('FR-35 벤처캐피털 IV: 첫 디지털·첫 비디지털 구매 독립 적용', () => {
  let s = mutate(startGame(['venture', 'insurer']), (x) => { x.players[0].era = 4; x.players[0].gold = 30; x.players[0].shop = ['chip', 'ai', 'steel', 'coal', null, null]; });
  s = act(s, { type: 'buy', pid: 0, slot: 0 });
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  s = act(s, { type: 'buy', pid: 0, slot: 2 });
  s = act(s, { type: 'buy', pid: 0, slot: 3 });
  assert.deepEqual(s.players[0].field.slice(0, 4).map((u) => u.growth), [3, 0, 1, 0]);
});

test('FR-35 벤처캐피털 I: 짝수 라운드 첫 ERA I 구매만', () => {
  let s = mutate(startGame(['venture', 'insurer']), (x) => { x.players[0].gold = 30; x.players[0].shop = ['steel', 'coal', 'gold']; });
  s = act(s, { type: 'buy', pid: 0, slot: 1 });
  assert.equal(s.players[0].field[0].growth, 0, '홀수 라운드');
  s = mutate(endBoth(s), (x) => { x.players[0].shop = ['steel', 'coal', 'gold']; });
  s = act(act(s, { type: 'buy', pid: 0, slot: 0 }), { type: 'buy', pid: 0, slot: 1 });
  assert.equal(s.players[0].field[1].growth, 1);
  assert.equal(s.players[0].field[2].growth, 0);
});

test('FR-35 독점 자본가: 왼쪽부터 한도 내 중복 일반 기업 강화', () => {
  let s = startGame(['monopolist', 'insurer']);
  s = place(place(place(s, 0, 0, 'rail'), 0, 1, 'coal'), 0, 2, 'rail');
  s = place(place(s, 0, 3, 'coal'), 0, 4, 'steel');
  const rows = calc(s).powers[0];
  assert.deepEqual(rows.map((r) => srcOf(r, 'monopolist')), [1, 1, 0, 0, 0]);
  const g = place(s, 0, 0, 'rail', { golden: true });
  assert.deepEqual(calc(g).powers[0].map((r) => srcOf(r, 'monopolist')), [0, 1, 0, 1, 0], '황금 제외 → 중복 rail 없음');
});

test('FR-35 중앙은행: 방향 선택·유지, 시대별 크기, III 긴축 시 물가 피해 -1', () => {
  let s = mutate(startGame(['central_bank', 'insurer']), (x) => { x.players[0].era = 2; });
  reject(assert, startGame(['insurer', 'insurer']), { type: 'setDirection', pid: 0, dir: 1 });
  reject(assert, s, { type: 'setDirection', pid: 0, dir: 2 });
  s = act(s, { type: 'setDirection', pid: 0, dir: -1 });
  assert.equal(engine.preview.economy(s).E[0], -2);
  assert.equal(engine.preview.economy(s).regime, -1);
  s = endBoth(s);
  assert.equal(s.players[0].cbDirection, -1, '유지');
  s = mutate(s, (x) => { x.players[0].era = 3; x.base.current = 0; });
  assert.ok(calc(s).players[0].priceDef.some((d) => d.src === 'central_bank'));
});

test('FR-35 헤지펀드: 첫 위험 투자 시 무작위 배치 기업 성장, IV 상대 최강 -2 예약', () => {
  let s = place(mutate(startGame(['hedge_fund', 'insurer']), (x) => { x.players[0].era = 2; }), 0, 2, 'coal');
  s = act(s, { type: 'risk', pid: 0, amount: 1 });
  assert.equal(s.players[0].field[2].growth, 1);
  s = act(s, { type: 'risk', pid: 0, amount: 1 });
  assert.equal(s.players[0].field[2].growth, 1, '첫 투자만');
  let e = act(mutate(startGame(['hedge_fund', 'insurer']), (x) => { x.players[0].era = 4; }), { type: 'risk', pid: 0, amount: 1 });
  assert.deepEqual(e.players[0].roundFx.strongestHits, [2]);
  const empty = act(mutate(startGame(['hedge_fund', 'insurer']), (x) => { x.players[0].era = 3; }), { type: 'risk', pid: 0, amount: 1 });
  assert.ok(empty.players[0].field.every((u) => u === null), '빈 필드에서도 예외 없음');
});

test('FR-35 원자재 상사 III: 물가 6 이상이면 원자재 +1 (방어 전 공통 I)', () => {
  let s = place(mutate(startGame(['commodity_trader', 'insurer']), (x) => { x.players[0].era = 3; x.round = 9; }), 0, 0, 'gold');
  assert.equal(calc(s).eco.I, 6);
  assert.equal(srcOf(calc(s).powers[0][0], 'commodity_trader'), 1);
  s = mutate(s, (x) => { x.round = 8; });
  assert.equal(srcOf(calc(s).powers[0][0], 'commodity_trader'), 0);
});

test('FR-35 사모펀드: 합성 기업 영구 +1, ERA III 첫 합성 +1G', () => {
  let s = startGame(['private_equity', 'insurer']);
  for (let i = 0; i < 3; i++) s = place(s, 0, i, 'coal');
  s = act(s, { type: 'merge', pid: 0, cid: 'coal' });
  assert.equal(s.players[0].field[0].growth, 1);
  let t = mutate(startGame(['private_equity', 'insurer']), (x) => { x.players[0].era = 3; });
  for (let i = 0; i < 3; i++) t = place(t, 0, i, 'coal');
  t = act(t, { type: 'merge', pid: 0, cid: 'coal' });
  assert.equal(t.players[0].gold, 6);
  assert.equal(t.players[0].field[0].growth, 2);
});

test('FR-28 신용평가사: 확정 스냅샷 확인 후 필드 내 재배치, 다른 캐릭터 접근 불가', () => {
  let s = startGame(['credit_rater', 'insurer']);
  s = place(place(s, 0, 0, 'coal'), 0, 1, 'gold');
  s = place(s, 1, 2, 'steel');
  s = endBoth(s);
  assert.equal(s.phase, 'review');
  reject(assert, s, { type: 'reviewPeek', pid: 1, markets: [0] });
  reject(assert, s, { type: 'reviewDone', pid: 1 });
  reject(assert, s, { type: 'move', pid: 0, from: { zone: 'field', idx: 0 }, to: { zone: 'field', idx: 2 } }); // 확인 전
  reject(assert, s, { type: 'reviewPeek', pid: 0, markets: [0, 1] }); // ERA I은 1곳
  s = act(s, { type: 'reviewPeek', pid: 0, markets: [2] });
  const v = engine.view(s, 0);
  assert.equal(v.review.peeked.field[0].unit.cid, 'steel');
  assert.equal(engine.view(s, 1).review.peeked, null);
  s = act(s, { type: 'move', pid: 0, from: { zone: 'field', idx: 0 }, to: { zone: 'field', idx: 2 } });
  reject(assert, s, { type: 'move', pid: 0, from: { zone: 'field', idx: 1 }, to: { zone: 'bench', idx: 0 } });
  s = act(s, { type: 'reviewDone', pid: 0 });
  assert.equal(s.phase, 'invest');
  assert.equal(s.round, 2);
  assert.equal(s.history[0].markets[2].winner, null, '재배치한 coal(3)과 steel(3) 무승부');
  assert.equal(s.players[0].eraAbilityUsed, true);
  // 같은 시대에 다시 검토 단계 없음
  s = endBoth(s);
  assert.equal(s.phase, 'invest');
});

test('FR-28 양측 신용평가사는 동일한 최초 스냅샷을 참조', () => {
  let s = startGame(['credit_rater', 'credit_rater']);
  s = mutate(s, (x) => { x.players[0].era = 3; x.players[1].era = 3; });
  s = place(place(s, 0, 0, 'coal'), 1, 0, 'steel');
  s = endBoth(s);
  s = act(s, { type: 'reviewPeek', pid: 0 });
  s = act(s, { type: 'move', pid: 0, from: { zone: 'field', idx: 0 }, to: { zone: 'field', idx: 4 } });
  s = act(s, { type: 'reviewPeek', pid: 1 });
  assert.equal(engine.view(s, 1).review.peeked.field[0].unit.cid, 'coal', '상대 재배치 전 스냅샷');
  assert.equal(engine.view(s, 0).review.peeked.field[0].unit.cid, 'steel');
  s = act(act(s, { type: 'reviewDone', pid: 0 }), { type: 'reviewDone', pid: 1 });
  assert.equal(s.round, 2);
});
