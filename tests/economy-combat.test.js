import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, ctx, act, startGame, mutate, place, endBoth } from './helpers.js';
import { judge } from '../src/engine/resolve.js';

const eco = (s) => engine.preview.economy(s);
const calc = (s) => engine.preview.round(s);

test('FR-25 R1 기본 압력 0, 예고값과 다음 라운드 실제값 일치', () => {
  let s = startGame();
  assert.equal(s.base.current, 0);
  for (let i = 0; i < 8; i++) {
    const next = s.base.next;
    assert.ok(ctx.rules.baseDeck.includes(next));
    s = endBoth(s);
    assert.equal(s.base.current, next);
  }
});

test('FR-26 E=+3/-3, B=0 → 균형 / B=1, E=+2/-1 → 완화', () => {
  let s = mutate(startGame(['central_bank', 'mint']), (x) => {
    x.players[0].era = 4;
    x.players[0].cbDirection = 1;
    x.players[1].perks = ['target', 'gold_standard'];
  });
  let e = eco(s);
  assert.deepEqual(e.E, [3, -3]);
  assert.equal(e.regime, 0);
  s = mutate(startGame(['mint', 'mint']), (x) => {
    x.base.current = 1;
    x.players[0].perks = ['expansion'];
    x.players[1].perks = ['gold_standard'];
  });
  s = place(s, 0, 0, 'development');
  e = eco(s);
  assert.deepEqual(e.E, [2, -1]);
  assert.equal(e.P, 2);
  assert.equal(e.regime, 1);
});

test('FR-26 E는 플레이어별 ±3 제한, P는 ±6 제한, 브레턴우즈는 B만 0', () => {
  let s = mutate(startGame(['central_bank', 'central_bank']), (x) => {
    for (const p of x.players) { p.era = 4; p.cbDirection = 1; p.perks = ['expansion']; }
    x.base.current = 2;
    x.players[0].roundFx.tempPressure = 3;
  });
  let e = eco(s);
  assert.deepEqual(e.E, [3, 3]);
  assert.equal(e.P, 6);
  s = mutate(s, (x) => { x.players[1].roundFx.baseZero = true; x.players[0].roundFx.tempPressure = 0; });
  e = eco(s);
  assert.equal(e.B, 0);
  assert.equal(e.P, 6);
});

test('FR-27 R8 완화, 추가 물가 +3 → I=10, 방어 12여도 피해 1, 공통 I 공유', () => {
  const s = mutate(startGame(['mint', 'mint']), (x) => {
    x.round = 8;
    x.base.current = 2;
    x.players[1].roundFx.commonPrice = 3;
    x.players[0].roundFx.priceDef = 12;
  });
  const c = calc(s);
  assert.equal(c.eco.regime, 1);
  assert.equal(c.eco.I, 10);
  assert.equal(c.players[0].priceDamage, 1);
  assert.equal(c.players[1].priceDamage, 10);
});

test('FR-27 반올림은 양수 0.5 올림, I 최소 1', () => {
  const at = (round, base = 0, mod = 0) => eco(mutate(startGame(['mint', 'mint']), (x) => { x.round = round; x.base.current = base; x.players[0].roundFx.commonPrice = mod; })).I;
  assert.equal(at(10), 7); // 6.5 → 7
  assert.equal(at(1), 1); // 0.65 → 1
  assert.equal(at(2, -2), 1, 'round(1.3)=1, 긴축 -2 → max(1, -1)');
  assert.equal(at(1, -6, -5), 1);
});

test('FR-29 기본 4·성장 2·완화 +2·지원 +2·교란 -4 → 최종 6', () => {
  let s = mutate(startGame(['mint', 'short_fund']), (x) => { x.base.current = 2; x.players[1].era = 2; });
  s = place(place(s, 0, 0, 'rail', { golden: true }), 0, 1, 'auto', { growth: 2 });
  s = act(s, { type: 'useAbility', pid: 1 });
  const row = calc(s).powers[0][1];
  assert.deepEqual([row.base, row.growth, row.regime, row.support, row.strongest, row.final], [4, 2, 2, 2, -4, 6]);
});

test('FR-29 맞은편 헤지펀드 교란(기본+영구 7 이상), 최강 동률 왼쪽, 최종 최소 0', () => {
  let s = startGame(['mint', 'short_fund']);
  s = place(place(s, 0, 0, 'auto', { growth: 3 }), 0, 1, 'auto', { growth: 2 });
  s = place(s, 1, 0, 'hedge');
  s = place(s, 1, 1, 'hedge', { golden: true });
  let p = calc(s).powers[0];
  assert.equal(p[0].hedge, -4);
  assert.equal(p[1].hedge, 0, '4+2=6 < 7');
  s = place(s, 0, 2, 'coal', { growth: 1 }); // 3+1 = 4
  s = place(s, 0, 3, 'gold', { growth: 2 }); // 2+2 = 4, 동률
  s = mutate(s, (x) => { x.players[0].field[0] = null; x.players[0].field[1] = null; });
  s = act(s, { type: 'useAbility', pid: 1 });
  p = calc(s).powers[0];
  assert.equal(p[2].strongest, -3, '동률 왼쪽');
  assert.equal(p[2].final, 1);
  assert.equal(p[3].strongest, 0);
});

test('FR-29 공매도 공격: 교란 후 최강의 경쟁력을 내림 절반으로, 다른 교란과 합산', () => {
  let s = mutate(startGame(['mint', 'short_fund']), (x) => { x.players[1].orders = ['short']; });
  s = place(s, 0, 0, 'coal', { growth: 6 }); // 9
  s = act(s, { type: 'useOrder', pid: 1, slot: 0 });
  assert.equal(calc(s).powers[0][0].final, 4);
  s = act(s, { type: 'useAbility', pid: 1 });
  assert.equal(calc(s).powers[0][0].final, 1, '9 - 5 - 3');
});

test('FR-30 내 2승/상대 3승 → 원피해 2, 방어 3이면 전투 피해 0', () => {
  let s = mutate(startGame(['insurer', 'mint']), (x) => { x.players[0].perks = ['safety']; });
  s = place(place(s, 0, 0, 'coal'), 0, 1, 'coal');
  s = place(place(place(s, 1, 2, 'coal'), 1, 3, 'coal'), 1, 4, 'coal');
  const c = calc(s);
  assert.deepEqual(c.markets.map((m) => m.winner), [0, 0, 1, 1, 1]);
  assert.equal(c.players[0].raw, 2);
  assert.equal(c.players[0].combatDamage, 0);
  assert.equal(c.players[1].raw, 0);
});

test('FR-30 빈 시장 0, 같은 값 무승부, 물가·전투 피해 동시 적용', () => {
  let s = place(place(startGame(['mint', 'mint']), 0, 0, 'coal'), 1, 0, 'coal');
  const c = calc(s);
  assert.equal(c.markets[0].winner, null);
  assert.deepEqual(c.markets.slice(1).map((m) => m.winner), [null, null, null, null]);
  s = place(startGame(['mint', 'mint']), 1, 0, 'coal');
  s = endBoth(s);
  const h = s.history[0];
  assert.equal(h.players[0].combatDamage, 2);
  assert.equal(h.players[0].priceDamage, 1);
  assert.equal(s.players[0].life, 75 - 3);
});

test('FR-31 자동차 승리 성장(균형 +1, 완화 +2), 은행 보너스 다음 R 지급', () => {
  let s = place(place(startGame(['mint', 'mint']), 0, 0, 'auto'), 0, 1, 'bank');
  s = endBoth(s);
  assert.equal(s.players[0].field[0].growth, 1);
  assert.equal(s.players[0].gold, 3 + 1 + 6);
  let e = mutate(place(startGame(['mint', 'mint']), 0, 0, 'auto', { golden: true }), (x) => { x.base.current = 2; });
  e = endBoth(e);
  assert.equal(e.players[0].field[0].growth, 4);
});

test('FR-31 지원 효과로 생긴 임시 경쟁력은 영구 성장으로 전환하지 않음, 지주회사는 다른 승리 산업 성장', () => {
  let s = place(place(place(startGame(['mint', 'mint']), 0, 0, 'rail'), 0, 1, 'holding'), 0, 2, 'steel');
  s = endBoth(s);
  const f = s.players[0].field;
  assert.equal(f[0].growth, 1);
  assert.equal(f[1].growth, 0, '자기 자신 제외');
  assert.equal(f[2].growth, 1);
  const s2 = endBoth(place(startGame(['mint', 'mint']), 0, 0, 'rail'));
  assert.equal(s2.players[0].field[0].growth, 0);
});

test('FR-32 생존 2/3에 피해 5/5 → -3/-2로 B 승, 동값 무승부, 40R 한도', () => {
  assert.deepEqual(judge(engine.ctx, { round: 5 }, [-3, -2]), { winner: 1, reason: 'double_bankrupt' });
  assert.deepEqual(judge(engine.ctx, { round: 5 }, [-2, -2]), { winner: null, reason: 'double_bankrupt_draw' });
  assert.deepEqual(judge(engine.ctx, { round: 5 }, [0, 4]), { winner: 1, reason: 'bankrupt' });
  assert.equal(judge(engine.ctx, { round: 5 }, [1, 4]), null);
  assert.deepEqual(judge(engine.ctx, { round: 40 }, [10, 4]), { winner: 0, reason: 'round_limit' });
  assert.deepEqual(judge(engine.ctx, { round: 40 }, [4, 4]), { winner: null, reason: 'round_limit_draw' });
});

test('FR-32 실제 결산: 동시 파산 시 보정 전 생존값 비교 후 표시값 0', () => {
  let s = mutate(startGame(['mint', 'mint']), (x) => { x.players[0].life = 2; x.players[1].life = 3; x.round = 7; });
  s = place(s, 1, 0, 'coal');
  s = place(s, 0, 1, 'coal');
  // 물가: round(0.65*7)=5, 전투 무승부(1:1) → 양측 피해 5
  s = endBoth(s);
  assert.equal(s.phase, 'ended');
  assert.equal(s.result.winner, 1);
  assert.deepEqual(s.players.map((p) => p.life), [0, 0]);
  assert.deepEqual(s.history.at(-1).players.map((p) => p.lifeAfterRaw), [-3, -2]);
});

test('FR-32 회복 상한 75', () => {
  let s = mutate(startGame(['mint', 'mint']), (x) => { x.players[0].era = 4; x.players[0].life = 70; x.players[0].orders = ['bailout']; });
  s = act(s, { type: 'useOrder', pid: 0, slot: 0 });
  assert.equal(s.players[0].life, 75);
});
