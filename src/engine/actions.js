// FR-03: 행동 검증 및 상태 전이. 각 행동은 check(검증, 상태 불변)와 run(변경)으로 나뉜다.
// applyAction은 원본에서 check 후 복제본에서만 run 하므로 실패한 요청은 어떤 상태도 바꾸지 않는다.

import { charVals, hasPerk, perkVal, company, isDigital, val } from './context.js';
import { drawNormal, rollShop, slotsFor } from './shop.js';
import { startRound } from './state.js';
import { applyResolve, randomFieldUnit } from './resolve.js';
import { pickOne, shuffle } from './rng.js';

// ───────── 비용 계산 (UI·AI·엔진 공용) ─────────

export function buyCost(ctx, p, cid) {
  let cost = ctx.rules.buyCost;
  if (hasPerk(p, 'mass') && !p.counters.industryDiscountUsed && ctx.companies[cid].sector === 'industry') cost -= perkVal(ctx, 'mass', 'industryDiscount');
  return Math.max(0, cost);
}

export function advanceCost(ctx, state, p) {
  if (p.era >= 4) return null;
  const elapsed = Math.max(0, state.round - p.eraEnteredRound);
  return Math.max(ctx.rules.advanceMinCost, ctx.rules.advanceBaseCost[p.era - 1] - elapsed);
}

/** 이번 일반 갱신이 무료인지와 그 출처 */
export function refreshInfo(ctx, state, p) {
  const first = p.counters.refreshes === 0;
  const cv = charVals(ctx, p);
  let firstFree = false;
  if (first) {
    if (hasPerk(p, 'liberal')) firstFree = true;
    if (p.character === 'commercial_bank' && cv.firstRefreshFree) firstFree = true;
    if (p.character === 'market_maker') {
      if (cv.firstRefreshFree === 'always') firstFree = true;
      if (cv.firstRefreshFree === 'even' && state.round % 2 === 0) firstFree = true;
    }
  }
  const free = firstFree || p.freeRefresh > 0;
  const guarantee = first && (p.refreshGuarantee || (p.character === 'market_maker' && cv.guarantee && free));
  return { cost: free ? 0 : ctx.rules.refreshCost, firstFree, useTicket: !firstFree && p.freeRefresh > 0, guarantee };
}

const cumRisk = (n) => Math.ceil(1.5 * n);

export function riskCost(ctx, p, amount) {
  const n = p.counters.riskGold;
  let cost = cumRisk(n + amount) - cumRisk(n);
  if (p.character === 'hedge_fund' && n === 0) cost -= charVals(ctx, p).riskDiscount;
  return Math.max(0, cost);
}

// ───────── 헬퍼 ─────────

const isIdx = (i, len) => Number.isInteger(i) && i >= 0 && i < len;

function zoneArr(p, zone) {
  if (zone === 'field') return p.field;
  if (zone === 'bench') return p.bench;
  return null;
}

function getPlayer(state, a) {
  return state.players[a.pid];
}

function investGuard(state, a, { allowPending = false } = {}) {
  if (a.pid !== 0 && a.pid !== 1) return '잘못된 플레이어';
  if (state.phase !== 'invest') return '투자 단계가 아닙니다';
  const p = state.players[a.pid];
  if (p.done) return '이미 투자를 종료했습니다';
  if (!allowPending && p.pendingReward) return '특별 보상을 먼저 선택해야 합니다';
  if (allowPending && !p.pendingReward) return '선택할 보상이 없습니다';
  return null;
}

function newUnit(state, cid) {
  return { uid: state.nextUid++, cid, golden: false, growth: 0 };
}

function mergeCandidates(p, cid) {
  const out = [];
  p.field.forEach((u, i) => { if (u && u.cid === cid && !u.golden) out.push({ zone: 'field', idx: i }); });
  p.bench.forEach((u, i) => { if (u && u.cid === cid && !u.golden) out.push({ zone: 'bench', idx: i }); });
  return out;
}

/** FR-21: 합성 보상 후보 */
function drawRewardCandidates(ctx, state, p) {
  const stream = state.rng.players[p.id].reward;
  const cv = charVals(ctx, p);
  const n = p.character === 'private_equity' && cv.candidates ? cv.candidates : ctx.rules.rewardCandidates;
  const picked = [];
  const key = (x) => `${x.kind}:${x.id}`;
  const has = (x) => picked.some((y) => key(y) === key(x));
  const ofEra = (kind, e) => {
    const list = kind === 'order' ? ctx.catalog.orders : ctx.catalog.perks.filter((k) => !p.perks.includes(k.id));
    return list.filter((x) => x.era === e).map((x) => ({ kind, id: x.id })).filter((x) => !has(x));
  };
  for (const kind of ['order', 'perk']) {
    for (let e = p.era; e >= 1; e--) {
      const list = ofEra(kind, e);
      if (list.length) { picked.push(pickOne(stream, list)); break; }
    }
  }
  for (let e = p.era; e >= 1 && picked.length < n; e--) {
    let rest = [...ofEra('order', e), ...ofEra('perk', e)];
    while (rest.length && picked.length < n) {
      picked.push(pickOne(stream, rest));
      rest = [...ofEra('order', e), ...ofEra('perk', e)];
    }
  }
  return shuffle(stream, picked);
}

function addGrowth(u, v) {
  if (u) u.growth += v;
}

function onBothDone(ctx, state, events) {
  state.snapshot = state.players.map((p) => structuredClone(p.field));
  const reviewers = state.players
    .filter((p) => p.character === 'credit_rater' && !p.eraAbilityUsed)
    .map((p) => p.id);
  if (reviewers.length) {
    state.phase = 'review';
    state.review = { pending: reviewers, peeked: {} };
    events.push({ type: 'review', reviewers });
    return;
  }
  finishRound(ctx, state, events);
}

function finishRound(ctx, state, events) {
  applyResolve(ctx, state, events);
  if (!state.result) startRound(ctx, state, events);
}

// ───────── 행동 정의 ─────────

export const ACTIONS = {
  selectCharacter: {
    check(ctx, s, a) {
      if (s.phase !== 'select') return '캐릭터 선택 단계가 아닙니다';
      const p = getPlayer(s, a);
      if (!p) return '잘못된 플레이어';
      if (p.character) return '이미 선택했습니다';
      if (!p.candidates.includes(a.characterId)) return '후보에 없는 캐릭터';
      return null;
    },
    run(ctx, s, a, ev) {
      getPlayer(s, a).character = a.characterId;
      if (s.players.every((p) => p.character)) startRound(ctx, s, ev);
    },
  },

  buy: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const p = getPlayer(s, a);
      const cid = isIdx(a.slot, p.shop.length) ? p.shop[a.slot] : null;
      if (!cid) return '구매할 카드가 없습니다';
      if (p.gold < buyCost(ctx, p, cid)) return '자금이 부족합니다';
      if (!p.field.includes(null) && !p.bench.includes(null)) return '빈 공간이 없습니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const cid = p.shop[a.slot];
      const cost = buyCost(ctx, p, cid);
      const c = ctx.companies[cid];
      p.gold -= cost;
      p.shop[a.slot] = null;
      const u = newUnit(s, cid);
      const fi = p.field.indexOf(null);
      if (fi >= 0) p.field[fi] = u; else p.bench[p.bench.indexOf(null)] = u;
      p.counters.purchases += 1;
      if (c.sector === 'industry') p.counters.industryDiscountUsed = true; // 강화 보유 여부와 무관하게 '라운드 첫 산업 구매'를 기록
      const first = p.counters.purchases === 1;
      if (first && hasPerk(p, 'compound')) addGrowth(u, perkVal(ctx, 'compound', 'firstBuyGrowth'));
      if (first && hasPerk(p, 'automation')) addGrowth(u, perkVal(ctx, 'automation', 'firstBuyGrowth'));
      if (p.character === 'venture') {
        const cv = charVals(ctx, p);
        const even = s.round % 2 === 0;
        if (cv.mode === 'evenEra1' && even && c.era === 1 && !p.counters.ventureEra1Done) { addGrowth(u, cv.growth); p.counters.ventureEra1Done = true; }
        if (cv.mode === 'evenFirst' && even && first) addGrowth(u, cv.growth);
        if (cv.mode === 'first' && first) addGrowth(u, cv.growth);
        if (cv.mode === 'digitalSplit') {
          if (isDigital(ctx, u) && !p.counters.ventureDigitalDone) { addGrowth(u, cv.digitalGrowth); p.counters.ventureDigitalDone = true; }
          else if (!isDigital(ctx, u) && !p.counters.ventureOtherDone) { addGrowth(u, cv.growth); p.counters.ventureOtherDone = true; }
        }
      }
      ev.push({ type: 'buy', pid: p.id, cid, cost, uid: u.uid });
      // FR-14: 라운드 첫 성공 구매 직후 그 슬롯 무료 보충 (동결 유지, 구매·갱신으로 집계하지 않음)
      if (!p.counters.refillUsed) {
        p.counters.refillUsed = true;
        const ncid = drawNormal(ctx, s.pool, s.rng.players[p.id].shop, p.era);
        p.shop[a.slot] = ncid;
        ev.push({ type: 'refill', pid: p.id, slot: a.slot, cid: ncid });
      }
    },
  },

  sell: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const arr = zoneArr(getPlayer(s, a), a.zone);
      if (!arr || !isIdx(a.idx, arr.length) || !arr[a.idx]) return '판매할 기업이 없습니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const arr = zoneArr(p, a.zone);
      const u = arr[a.idx];
      let gold = ctx.rules.sellValue;
      if (p.counters.sales === 0) {
        // 첫 판매 보너스는 판매 직전 배치 상태 기준
        for (const f of p.field) if (f && f.cid === 'exchange') gold += val(ctx, f, 'firstSaleGold');
        if (p.character === 'market_maker') gold += charVals(ctx, p).firstSaleGold ?? 0;
      }
      arr[a.idx] = null;
      s.pool[u.cid] += u.golden ? 3 : 1;
      p.gold += gold;
      p.counters.sales += 1;
      ev.push({ type: 'sell', pid: p.id, cid: u.cid, golden: u.golden, gold });
    },
  },

  refresh: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const p = getPlayer(s, a);
      if (p.gold < refreshInfo(ctx, s, p).cost) return '자금이 부족합니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const info = refreshInfo(ctx, s, p);
      p.gold -= info.cost;
      if (info.useTicket) p.freeRefresh -= 1;
      p.frozen = false;
      rollShop(ctx, s, p, info.guarantee ? 'highest' : null);
      p.counters.refreshes += 1;
      ev.push({ type: 'refresh', pid: p.id, cost: info.cost, guarantee: info.guarantee });
    },
  },

  freeze: {
    check(ctx, s, a) { return investGuard(s, a); },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      p.frozen = !p.frozen;
      ev.push({ type: 'freeze', pid: p.id, frozen: p.frozen });
    },
  },

  advance: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const p = getPlayer(s, a);
      if (p.era >= 4) return '최종 시대입니다';
      if (p.counters.advanced) return '이번 라운드에 이미 발전했습니다';
      if (p.gold < advanceCost(ctx, s, p)) return '자금이 부족합니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const cost = advanceCost(ctx, s, p);
      p.gold -= cost;
      p.era += 1;
      p.eraEnteredRound = s.round;
      p.counters.advanced = true;
      p.eraAbilityUsed = false; // 시대당 1회 능력은 새 시대 권한으로 초기화 (중첩 없음)
      p.frozen = false;
      rollShop(ctx, s, p, { era: p.era }); // 무료 갱신, 일반 갱신권/보장 미소비
      p.stats.advances.push({ era: p.era, round: s.round });
      ev.push({ type: 'advance', pid: p.id, era: p.era, cost, slots: slotsFor(ctx, p.era) });
    },
  },

  move: {
    check(ctx, s, a) {
      const p = getPlayer(s, a);
      if (!p) return '잘못된 플레이어';
      const from = zoneArr(p, a.from?.zone);
      const to = zoneArr(p, a.to?.zone);
      if (!from || !to) return '잘못된 위치';
      if (!isIdx(a.from.idx, from.length) || !isIdx(a.to.idx, to.length)) return '잘못된 위치';
      if (!from[a.from.idx]) return '이동할 기업이 없습니다';
      if (a.from.zone === a.to.zone && a.from.idx === a.to.idx) return '같은 위치입니다';
      if (s.phase === 'review') {
        if (!s.review.pending.includes(p.id) || !s.review.peeked[p.id]) return '검토 권한이 없습니다';
        if (a.from.zone !== 'field' || a.to.zone !== 'field') return '검토 중에는 필드 안에서만 재배치할 수 있습니다';
        return null;
      }
      return investGuard(s, a);
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const from = zoneArr(p, a.from.zone);
      const to = zoneArr(p, a.to.zone);
      const tmp = to[a.to.idx];
      to[a.to.idx] = from[a.from.idx];
      from[a.from.idx] = tmp;
      ev.push({ type: 'move', pid: p.id, from: a.from, to: a.to });
    },
  },

  merge: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      if (!ctx.companies[a.cid]) return '잘못된 기업';
      if (mergeCandidates(getPlayer(s, a), a.cid).length < 3) return '동일 일반 기업 3장이 필요합니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const [first, ...rest] = mergeCandidates(p, a.cid).slice(0, 3);
      const units = [first, ...rest].map((pos) => zoneArr(p, pos.zone)[pos.idx]);
      const cv = charVals(ctx, p);
      let growth = units.reduce((n, u) => n + u.growth, 0);
      if (p.character === 'private_equity') growth += cv.mergeGrowth;
      const golden = { uid: units[0].uid, cid: a.cid, golden: true, growth };
      zoneArr(p, first.zone)[first.idx] = golden;
      for (const pos of rest) zoneArr(p, pos.zone)[pos.idx] = null;
      p.counters.merges += 1;
      p.stats.merges += 1;
      let gold = 0;
      if (p.counters.merges === 1) {
        if (hasPerk(p, 'reinvest')) gold += perkVal(ctx, 'reinvest', 'firstMergeGold');
        if (hasPerk(p, 'liberal')) gold += perkVal(ctx, 'liberal', 'firstMergeGold');
        if (p.character === 'private_equity' && cv.firstMergeGold) gold += cv.firstMergeGold;
      }
      p.gold += gold;
      p.pendingReward = { candidates: drawRewardCandidates(ctx, s, p) };
      ev.push({ type: 'merge', pid: p.id, cid: a.cid, uid: golden.uid, gold, candidates: p.pendingReward.candidates });
    },
  },

  chooseReward: {
    check(ctx, s, a) {
      const g = investGuard(s, a, { allowPending: true }); if (g) return g;
      const p = getPlayer(s, a);
      const c = isIdx(a.index, p.pendingReward.candidates.length) ? p.pendingReward.candidates[a.index] : null;
      if (!c) return '잘못된 후보';
      const list = c.kind === 'order' ? p.orders : p.perks;
      const max = c.kind === 'order' ? ctx.rules.orderMax : ctx.rules.perkMax;
      if (c.kind === 'perk' && p.perks.includes(c.id)) return '이미 보유한 강화입니다';
      if (list.length >= max) {
        if (a.replace === undefined || a.replace === null) return '보관함이 가득 찼습니다. 교체할 항목을 고르거나 포기하세요';
        if (!isIdx(a.replace, list.length)) return '잘못된 교체 대상';
      }
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const c = p.pendingReward.candidates[a.index];
      const list = c.kind === 'order' ? p.orders : p.perks;
      const max = c.kind === 'order' ? ctx.rules.orderMax : ctx.rules.perkMax;
      let replaced = null;
      if (list.length >= max) { replaced = list[a.replace]; list[a.replace] = c.id; } else list.push(c.id);
      if (c.kind === 'perk') p.stats.perksTaken += 1;
      p.pendingReward = null;
      ev.push({ type: 'reward', pid: p.id, kind: c.kind, id: c.id, replaced });
    },
  },

  skipReward: {
    check(ctx, s, a) { return investGuard(s, a, { allowPending: true }); },
    run(ctx, s, a, ev) {
      getPlayer(s, a).pendingReward = null;
      ev.push({ type: 'rewardSkip', pid: a.pid });
    },
  },

  useOrder: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const p = getPlayer(s, a);
      if (p.counters.orderUsed) return '이번 라운드에 이미 주문을 사용했습니다';
      const id = isIdx(a.slot, p.orders.length) ? p.orders[a.slot] : null;
      if (!id) return '주문이 없습니다';
      if (ctx.orders[id].target === 'field' && !(isIdx(a.target, p.field.length) && p.field[a.target])) return '내 배치 기업을 지정해야 합니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const id = p.orders[a.slot];
      const o = ctx.orders[id];
      const v = o.values;
      const fx = p.roundFx;
      if (v.gold) p.gold += v.gold;
      if (v.life) p.life = Math.min(ctx.rules.lifeCap, p.life + v.life);
      if (v.growthTarget) addGrowth(p.field[a.target], v.growthTarget);
      if (v.growthTargetAndNeighbors) for (const j of [a.target - 1, a.target, a.target + 1]) addGrowth(p.field[j], v.growthTargetAndNeighbors);
      if (v.growthIndustry) p.field.forEach((u) => { if (u && company(ctx, u).sector === 'industry') addGrowth(u, v.growthIndustry); });
      if (v.growthAll) p.field.forEach((u) => addGrowth(u, v.growthAll));
      if (v.priceDef) fx.priceDef += v.priceDef;
      if (v.tempPressure) fx.tempPressure += v.tempPressure;
      if (v.commonPrice) fx.commonPrice += v.commonPrice;
      if (v.baseZero) fx.baseZero = true;
      if (v.sectorBonus) fx.sectorBonus[o.sector] += v.sectorBonus;
      if (v.halveStrongest) fx.halveStrongest = true;
      p.orders.splice(a.slot, 1);
      p.counters.orderUsed = true;
      p.stats.ordersUsed += 1;
      ev.push({ type: 'order', pid: p.id, id, target: a.target ?? null });
    },
  },

  risk: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const p = getPlayer(s, a);
      if (!Number.isInteger(a.amount) || a.amount < 1) return '잘못된 금액';
      if (p.counters.riskGold + a.amount > ctx.rules.riskMax) return '이번 라운드 위험 투자 한도 초과';
      if (p.life - riskCost(ctx, p, a.amount) <= 0) return '생존 자산이 부족합니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const cost = riskCost(ctx, p, a.amount);
      const firstRisk = p.counters.riskGold === 0;
      const before = p.counters.riskGold;
      p.life -= cost;
      p.gold += a.amount;
      p.counters.riskGold += a.amount;
      if (p.character === 'hedge_fund' && firstRisk) {
        const cv = charVals(ctx, p);
        if (cv.growth) addGrowth(randomFieldUnit(s, p), cv.growth);
        if (cv.strongestHit) p.roundFx.strongestHits.push(cv.strongestHit);
      }
      if (hasPerk(p, 'riskcapital')) {
        const cap = ctx.perks.riskcapital.limits.maxPerRound;
        const n = Math.max(0, Math.min(a.amount, cap - before));
        for (let i = 0; i < n; i++) addGrowth(randomFieldUnit(s, p), perkVal(ctx, 'riskcapital', 'growthPerGold'));
      }
      ev.push({ type: 'risk', pid: p.id, amount: a.amount, cost });
    },
  },

  setDirection: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      if (getPlayer(s, a).character !== 'central_bank') return '중앙은행만 사용할 수 있습니다';
      if (![-1, 0, 1].includes(a.dir)) return '잘못된 방향';
      return null;
    },
    run(ctx, s, a, ev) {
      getPlayer(s, a).cbDirection = a.dir;
      ev.push({ type: 'direction', pid: a.pid, dir: a.dir });
    },
  },

  useAbility: {
    check(ctx, s, a) {
      const g = investGuard(s, a); if (g) return g;
      const p = getPlayer(s, a);
      if (!['mint', 'short_fund'].includes(p.character)) return '사용할 수 있는 능력이 없습니다';
      if (p.eraAbilityUsed) return '이번 시대에 이미 사용했습니다';
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const cv = charVals(ctx, p);
      if (p.character === 'mint') { p.gold += cv.gold; p.roundFx.commonPrice += cv.commonPrice; }
      if (p.character === 'short_fund') p.roundFx.strongestHits.push(cv.strongestHit);
      p.eraAbilityUsed = true;
      ev.push({ type: 'ability', pid: p.id, character: p.character });
    },
  },

  endInvest: {
    check(ctx, s, a) { return investGuard(s, a); },
    run(ctx, s, a, ev) {
      getPlayer(s, a).done = true;
      ev.push({ type: 'endInvest', pid: a.pid });
      if (s.players.every((p) => p.done)) onBothDone(ctx, s, ev);
    },
  },

  // FR-28: 신용평가사 검토
  reviewPeek: {
    check(ctx, s, a) {
      if (s.phase !== 'review') return '검토 단계가 아닙니다';
      const p = getPlayer(s, a);
      if (!p || !s.review.pending.includes(p.id)) return '검토 권한이 없습니다';
      if (s.review.peeked[p.id]) return '이미 확인했습니다';
      const need = charVals(ctx, p).markets;
      const m = a.markets ?? [];
      if (need < ctx.rules.fieldSize) {
        if (m.length !== need || new Set(m).size !== need || m.some((i) => !isIdx(i, ctx.rules.fieldSize))) return `확인할 시장 ${need}곳을 지정하세요`;
      }
      return null;
    },
    run(ctx, s, a, ev) {
      const p = getPlayer(s, a);
      const need = charVals(ctx, p).markets;
      const markets = need >= ctx.rules.fieldSize ? [0, 1, 2, 3, 4] : a.markets.slice();
      const oppSnap = s.snapshot[1 - p.id];
      s.review.peeked[p.id] = { markets, field: markets.map((i) => ({ idx: i, unit: oppSnap[i] ? structuredClone(oppSnap[i]) : null })) };
      p.eraAbilityUsed = true;
      ev.push({ type: 'reviewPeek', pid: p.id, markets });
    },
  },

  reviewDone: {
    check(ctx, s, a) {
      if (s.phase !== 'review') return '검토 단계가 아닙니다';
      if (!s.review.pending.includes(a.pid)) return '검토 권한이 없습니다';
      return null;
    },
    run(ctx, s, a, ev) {
      s.review.pending = s.review.pending.filter((x) => x !== a.pid);
      ev.push({ type: 'reviewDone', pid: a.pid });
      if (!s.review.pending.length) finishRound(ctx, s, ev);
    },
  },
};
