import { readFileSync } from 'node:fs';
import { createEngine } from '../src/engine/index.js';

export const catalog = JSON.parse(readFileSync(new URL('../content/catalog.json', import.meta.url), 'utf8'));
export const engine = createEngine(catalog);
export const ctx = engine.ctx;

/** 행동 적용, 실패 시 예외 */
export function act(state, action) {
  const r = engine.apply(state, action);
  if (!r.ok) throw new Error(`${action.type} 실패: ${r.error}`);
  return r.state;
}

/** 실패해야 하는 행동: 에러 문자열 반환 + 상태 불변 확인 */
export function reject(assert, state, action) {
  const before = JSON.stringify(state);
  const r = engine.apply(state, action);
  assert.equal(r.ok, false, `${action.type}는 거부되어야 함`);
  assert.equal(JSON.stringify(r.state), before, '실패한 행동이 상태를 바꿈');
  return r.error;
}

/** 캐릭터를 지정해 R1 투자 단계까지 진행 */
export function startGame(chars = ['insurer', 'insurer'], seed = 'test-seed') {
  let s = engine.createGame({ seed, candidates: chars.map((c) => [c]) });
  s = act(s, { type: 'selectCharacter', pid: 0, characterId: chars[0] });
  s = act(s, { type: 'selectCharacter', pid: 1, characterId: chars[1] });
  return s;
}

/**
 * 테스트용 직접 배치 (재고 보존을 신경쓰지 않는 단위 시나리오 전용).
 * 반환된 state는 복제본.
 */
export function place(state, pid, idx, cid, { golden = false, growth = 0, zone = 'field' } = {}) {
  const s = structuredClone(state);
  const arr = zone === 'field' ? s.players[pid].field : s.players[pid].bench;
  arr[idx] = { uid: s.nextUid++, cid, golden, growth };
  return s;
}

export function mutate(state, fn) {
  const s = structuredClone(state);
  fn(s);
  return s;
}

/** 양측 투자 종료 (검토 단계 없음 가정) */
export function endBoth(state) {
  let s = state;
  for (const pid of [0, 1]) if (s.phase === 'invest' && !s.players[pid].done) s = act(s, { type: 'endInvest', pid });
  return s;
}
