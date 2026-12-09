// FR-04: 정보 공개 경계. UI와 AI는 이 뷰만 받는다.
// 비공개: 상대 현재 자금·필드·예비·상점·주문·강화·이번 라운드 행동 효과, 공유 재고(pool), RNG, 시드.

import { persistentPressure } from './resolve.js';
import { advanceCost, buyCost, refreshInfo, riskCost } from './actions.js';

const sum = (list) => list.reduce((n, x) => n + x.v, 0);

/**
 * 결산 결과는 공개 정보지만, 상대의 강화·주문을 드러내는 출처 내역은 합계로만 제공한다.
 * (FR-33 기여도 표시는 시장별 단계 합계로 충분하고, FR-04는 상대 강화를 비공개로 규정)
 */
function publicHistoryEntry(entry, pid) {
  if (!entry) return null;
  const opp = 1 - pid;
  const { E, S, ...ecoPublic } = entry.eco;
  return {
    round: entry.round,
    eco: { ...ecoPublic, myE: E[pid], myS: S[pid] },
    markets: entry.markets,
    powers: entry.powers.map((rows, i) => (i === pid ? rows : rows.map((r) => (r ? (({ supportSrc, ...rest }) => rest)(r) : null)))),
    result: entry.result,
    players: entry.players.map((pl, i) => {
      if (i !== opp) return pl;
      const { nextGold, growth, combatDef, priceDef, ...rest } = pl;
      return { ...rest, combatDefTotal: sum(combatDef), priceDefTotal: sum(priceDef) };
    }),
  };
}

export function getPlayerView(ctx, state, pid) {
  const me = state.players[pid];
  const opp = state.players[1 - pid];
  const invest = state.phase === 'invest';
  const ri = invest ? refreshInfo(ctx, state, me) : null;
  const costs = invest
    ? {
        buy: me.shop.map((cid) => (cid ? buyCost(ctx, me, cid) : null)),
        advance: advanceCost(ctx, state, me),
        refresh: ri.cost,
        refreshGuarantee: ri.guarantee,
        risk: [1, 2, 3].map((n) => (me.counters.riskGold + n <= ctx.rules.riskMax ? riskCost(ctx, me, n) : null)),
      }
    : null;
  return {
    pid,
    round: state.round,
    phase: state.phase,
    mode: state.mode,
    base: { ...state.base },
    me: structuredClone(me),
    myPressure: persistentPressure(ctx, me),
    costs,
    opponent: {
      id: opp.id,
      // 선택 단계에서는 상대의 선택을 숨겨 카운터픽을 막는다
      character: state.phase === 'select' ? null : opp.character,
      lastResolved: opp.lastResolved ? structuredClone(opp.lastResolved) : null,
    },
    review: state.phase === 'review'
      ? { pending: state.review.pending.includes(pid), peeked: state.review.peeked[pid] ? structuredClone(state.review.peeked[pid]) : null }
      : null,
    lastRound: publicHistoryEntry(state.history[state.history.length - 1], pid),
    result: state.result ? { ...state.result } : null,
  };
}
