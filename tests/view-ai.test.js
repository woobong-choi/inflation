import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, catalog, act, startGame, mutate, place } from './helpers.js';
import { playAiGame, createBot } from '../src/ai/bot.js';

test('FR-04 플레이어 뷰에서 비공개 필드 제외', () => {
  let s = mutate(startGame(['mint', 'insurer']), (x) => { x.players[1].orders = ['loan']; x.players[1].perks = ['scale']; x.players[1].gold = 42; });
  s = place(s, 1, 0, 'steel');
  const v = engine.view(s, 0);
  assert.deepEqual(Object.keys(v.opponent).sort(), ['character', 'id', 'lastResolved']);
  const json = JSON.stringify(v);
  for (const k of ['"pool"', '"rng"', '"seed"', '"setup"', '"actions"']) assert.ok(!json.includes(k), `${k} 노출`);
  assert.ok(!json.includes('"gold":42'));
  assert.equal(v.opponent.lastResolved, null);
  assert.deepEqual(v.base, s.base, '기본 압력 현재/다음 공개');
});

test('FR-04 직전 결산의 상대 생존·시대·필드만 공개, 상대 다음 자금 내역 숨김', () => {
  let s = place(startGame(['mint', 'insurer']), 1, 0, 'bank');
  s = act(act(s, { type: 'endInvest', pid: 0 }), { type: 'endInvest', pid: 1 });
  s = mutate(s, (x) => { x.players[1].field[1] = { uid: 999, cid: 'gold', golden: false, growth: 0 }; });
  const v = engine.view(s, 0);
  assert.equal(v.opponent.lastResolved.field[0].cid, 'bank');
  assert.equal(v.opponent.lastResolved.field[1], null, '결산 이후 변경은 비공개');
  assert.equal(v.lastRound.players[1].nextGold, undefined);
  assert.ok(Array.isArray(v.lastRound.players[0].nextGold));
});

test('FR-36 AI가 12종 캐릭터 모두로 경기 완주 (불법 행동·예외 없음)', () => {
  const ids = catalog.characters.map((c) => c.id);
  ids.forEach((id, i) => {
    const s = playAiGame(engine, { seed: `ai-${id}`, characters: [id, ids[(i + 5) % ids.length]] });
    assert.equal(s.phase, 'ended', id);
    assert.ok(s.result);
    assert.ok(s.round >= 1 && s.round <= 40, `${id} round ${s.round}`);
  });
});

test('FR-36 AI는 뷰와 합법 행동만 받는다', () => {
  const bot = createBot(catalog);
  const s = startGame(['mint', 'insurer']);
  const view = engine.view(s, 0);
  const a = bot.choose(view, engine.legalActions(s, 0));
  assert.equal(engine.check(s, a), null);
  assert.equal(bot.choose.length, 2);
});

test('FR-33 기록 내보내기: 필수 필드, 피해 수치가 실제 상태와 일치', () => {
  const s = playAiGame(engine, { seed: 'record', characters: ['insurer', 'mint'] });
  const rec = engine.exportRecord(s);
  for (const k of ['ruleset', 'seed', 'mode', 'characters', 'actions', 'history', 'winner']) assert.ok(k in rec, k);
  assert.deepEqual(rec.characters, ['insurer', 'mint']);
  for (const h of rec.history) {
    for (const p of h.players) assert.equal(p.lifeAfterRaw, p.lifeBefore - p.combatDamage - p.priceDamage);
  }
  const last = rec.history.at(-1);
  assert.deepEqual(last.players.map((p) => Math.max(0, p.lifeAfterRaw)), s.players.map((p) => p.life));
  assert.deepEqual(engine.replay(JSON.parse(JSON.stringify(rec))), s, 'JSON 직렬화 후 재생 일치');
});

test('legalActions는 엔진 check와 같은 기준', () => {
  const s = startGame();
  for (const a of engine.legalActions(s, 0)) assert.equal(engine.check(s, a), null);
  assert.ok(engine.legalActions(s, 0).some((a) => a.type === 'endInvest'));
});

test('FR-04 상대가 이번 라운드에 쓴 주문·능력 효과는 투자 중 노출되지 않고 결산에서만 합산', () => {
  let s = mutate(startGame(['mint', 'mint']), (x) => { x.players[1].era = 2; x.players[1].orders = ['bretton']; x.base.current = 2; });
  const before = JSON.stringify(engine.view(s, 0));
  s = act(s, { type: 'useOrder', pid: 1, slot: 0 });
  s = act(s, { type: 'useAbility', pid: 1 });
  assert.equal(JSON.stringify(engine.view(s, 0)), before, '상대 행동 후 내 뷰가 변하면 안 됨');
  const e = engine.preview.economy(s);
  assert.equal(e.B, 0);
  assert.equal(e.I, 1, 'round(0.65)=1, 브레턴우즈 -2, 조폐국 ERA II +2');
  assert.equal(e.regime, 0, '기본 압력 2가 0으로');
});

test('FR-04 결산 내역의 상대 강화 출처는 합계로만 공개', () => {
  let s = mutate(startGame(['mint', 'mint']), (x) => { x.players[1].perks = ['gold_standard', 'scale']; });
  s = place(place(place(s, 1, 0, 'steel'), 1, 1, 'steel'), 1, 2, 'rail');
  s = act(act(s, { type: 'endInvest', pid: 0 }), { type: 'endInvest', pid: 1 });
  const json = JSON.stringify(engine.view(s, 0).lastRound);
  for (const k of ['gold_standard', '"scale"']) assert.ok(!json.includes(k), `${k} 노출`);
  const lr = engine.view(s, 0).lastRound;
  assert.equal(lr.players[1].priceDefTotal, 1);
  assert.equal(lr.eco.E, undefined);
  assert.ok(JSON.stringify(engine.view(s, 1).lastRound).includes('gold_standard'), '자기 내역은 공개');
});

test('FR-01 선택 단계에서 상대 캐릭터 비공개', () => {
  let s = engine.createGame({ seed: 'pick', candidates: [['mint'], ['insurer']] });
  s = act(s, { type: 'selectCharacter', pid: 0, characterId: 'mint' });
  assert.equal(engine.view(s, 1).opponent.character, null);
  s = act(s, { type: 'selectCharacter', pid: 1, characterId: 'insurer' });
  assert.equal(engine.view(s, 1).opponent.character, 'mint');
});
