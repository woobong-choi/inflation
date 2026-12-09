// 규칙 엔진 공개 API. Node와 브라우저에서 동일하게 동작한다 (DOM·fs 미사용).
//
//   const engine = createEngine(catalog);
//   let state = engine.createGame({ seed: 'abc', mode: 'ai' });
//   const r = engine.apply(state, { type: 'selectCharacter', pid: 0, characterId: 'mint' });
//   if (r.ok) state = r.state;           // 실패 시 r.state는 원본 그대로
//
// 상태는 순수 JSON 객체이며 apply는 원본을 변경하지 않는다.

import { createContext } from './context.js';
import { createGame } from './state.js';
import { ACTIONS, buyCost, advanceCost, refreshInfo, riskCost } from './actions.js';
import { getPlayerView } from './view.js';
import { computeRound, computeEconomy, persistentPressure } from './resolve.js';
import { inventoryTotal, inventoryByCompany } from './shop.js';

export function createEngine(catalog) {
  const ctx = createContext(catalog);

  function check(state, action) {
    const def = ACTIONS[action?.type];
    if (!def) return '알 수 없는 행동';
    if (state.phase === 'ended') return '경기가 종료되었습니다';
    return def.check(ctx, state, action);
  }

  function apply(state, action) {
    const error = check(state, action);
    if (error) return { ok: false, error, state, events: [] };
    const next = structuredClone(state);
    const events = [];
    ACTIONS[action.type].run(ctx, next, action, events);
    next.actions.push(structuredClone(action));
    return { ok: true, state: next, events };
  }

  function candidateActions(state, pid) {
    const p = state.players[pid];
    const out = [];
    if (state.phase === 'select') {
      for (const c of p.candidates) out.push({ type: 'selectCharacter', pid, characterId: c });
      return out;
    }
    if (state.phase === 'review') {
      const n = ctx.characters[p.character]?.eraValues[p.era - 1]?.markets ?? 0;
      if (n >= ctx.rules.fieldSize) out.push({ type: 'reviewPeek', pid, markets: [0, 1, 2, 3, 4] });
      else if (n === 1) for (let i = 0; i < 5; i++) out.push({ type: 'reviewPeek', pid, markets: [i] });
      else if (n === 2) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) out.push({ type: 'reviewPeek', pid, markets: [i, j] });
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (i !== j) out.push({ type: 'move', pid, from: { zone: 'field', idx: i }, to: { zone: 'field', idx: j } });
      out.push({ type: 'reviewDone', pid });
      return out;
    }
    if (state.phase !== 'invest') return out;
    if (p.pendingReward) {
      p.pendingReward.candidates.forEach((c, index) => {
        out.push({ type: 'chooseReward', pid, index });
        const max = c.kind === 'order' ? ctx.rules.orderMax : ctx.rules.perkMax;
        for (let r = 0; r < max; r++) out.push({ type: 'chooseReward', pid, index, replace: r });
      });
      out.push({ type: 'skipReward', pid });
      return out;
    }
    p.shop.forEach((_, slot) => out.push({ type: 'buy', pid, slot }));
    const zones = [['field', p.field.length], ['bench', p.bench.length]];
    for (const [zone, n] of zones) for (let idx = 0; idx < n; idx++) out.push({ type: 'sell', pid, zone, idx });
    for (const [fz, fn] of zones) for (let fi = 0; fi < fn; fi++) for (const [tz, tn] of zones) for (let ti = 0; ti < tn; ti++) {
      out.push({ type: 'move', pid, from: { zone: fz, idx: fi }, to: { zone: tz, idx: ti } });
    }
    const cids = new Set([...p.field, ...p.bench].filter(Boolean).map((u) => u.cid));
    for (const cid of cids) out.push({ type: 'merge', pid, cid });
    p.orders.forEach((id, slot) => {
      if (ctx.orders[id].target === 'field') p.field.forEach((_, t) => out.push({ type: 'useOrder', pid, slot, target: t }));
      else out.push({ type: 'useOrder', pid, slot });
    });
    for (const amount of [1, 2, 3]) out.push({ type: 'risk', pid, amount });
    for (const dir of [-1, 0, 1]) out.push({ type: 'setDirection', pid, dir });
    out.push({ type: 'refresh', pid }, { type: 'freeze', pid }, { type: 'advance', pid }, { type: 'useAbility', pid }, { type: 'endInvest', pid });
    return out;
  }

  /** 현재 합법인 행동 목록 (UI·AI 공용, 엔진 check와 동일 기준) */
  function legalActions(state, pid) {
    return candidateActions(state, pid).filter((a) => check(state, a) === null);
  }

  /** FR-33: 경기 기록 내보내기 */
  function exportRecord(state) {
    return {
      ruleset: state.ruleset,
      seed: state.seed,
      mode: state.mode,
      setup: structuredClone(state.setup),
      characters: state.players.map((p) => p.character),
      actions: structuredClone(state.actions),
      history: structuredClone(state.history),
      winner: state.result ? state.result.winner : undefined,
    };
  }

  /** 기록 재생 (FR-02 결정론 검증용) */
  function replay(record) {
    let s = createGame(ctx, { seed: record.seed, mode: record.mode, candidates: record.setup?.candidates ?? undefined });
    for (const a of record.actions) {
      const r = apply(s, a);
      if (!r.ok) throw new Error(`replay failed at ${JSON.stringify(a)}: ${r.error}`);
      s = r.state;
    }
    return s;
  }

  return {
    ctx,
    catalog,
    createGame: (opts) => createGame(ctx, opts),
    check,
    apply,
    legalActions,
    view: (state, pid) => getPlayerView(ctx, state, pid),
    exportRecord,
    replay,
    costs: {
      buy: (p, cid) => buyCost(ctx, p, cid),
      advance: (state, p) => advanceCost(ctx, state, p),
      refresh: (state, p) => refreshInfo(ctx, state, p),
      risk: (p, n) => riskCost(ctx, p, n),
    },
    preview: {
      round: (state) => computeRound(ctx, state),
      economy: (state) => computeEconomy(ctx, state),
      pressure: (p) => persistentPressure(ctx, p),
    },
    inventory: { total: inventoryTotal, byCompany: inventoryByCompany },
  };
}
