// FR-25~33: 경제 국면, 공통 물가, 경쟁력 산출, 시장 전투, 결산 성장, 승패 판정.
// computeRound는 상태를 변경하지 않는 순수 계산이며, applyResolve가 그 결과를 상태에 반영한다.

import { val, lim, company, isDigital, charVals, hasPerk, perkVal, clip } from './context.js';
import { randInt } from './rng.js';

const neighbors = (field, i) => [field[i - 1] ?? null, field[i + 1] ?? null];

/** FR-26: 플레이어 지속 압력 E (배치 기업·강화·중앙은행), -3~3 제한 */
export function persistentPressure(ctx, p) {
  let e = 0;
  for (const u of p.field) if (u) e += val(ctx, u, 'pressure');
  for (const id of p.perks) e += ctx.perks[id].values.pressure ?? 0;
  if (p.character === 'central_bank') e += p.cbDirection * charVals(ctx, p).magnitude;
  const cap = ctx.rules.playerPressureCap;
  return clip(e, -cap, cap);
}

export function roundHalfUpPct(round, pct) {
  // round(pct/100 * R), 양수 0.5 올림을 정수 연산으로
  return Math.floor((pct * round + 50) / 100);
}

/** FR-25~27 */
export function computeEconomy(ctx, state) {
  const r = ctx.rules;
  // 공통 변동은 각 플레이어 roundFx에 따로 기록되어 투자 중 상대에게 노출되지 않고, 결산에서만 합산된다 (FR-04)
  const baseZero = state.players.some((p) => p.roundFx.baseZero);
  const commonPrice = state.players.reduce((n, p) => n + p.roundFx.commonPrice, 0);
  const B = baseZero ? 0 : state.base.current;
  const E = state.players.map((p) => persistentPressure(ctx, p));
  const S = state.players.map((p) => p.roundFx.tempPressure);
  const P = clip(B + E[0] + E[1] + S[0] + S[1], -r.totalPressureCap, r.totalPressureCap);
  const regime = P <= r.tightMax ? -1 : P >= r.easingMin ? 1 : 0;
  const I = Math.max(1, roundHalfUpPct(state.round, r.priceRoundFactorPct) + r.pricePerRegime * regime + commonPrice);
  return { B, E, S, P, regime, I };
}

/** FR-29 단계 3: 지원·자체 효과 (공통 스냅샷 = 단계 2 이후 배치 상태, 효과끼리 연쇄하지 않음) */
function supportBonuses(ctx, p, eco) {
  const f = p.field;
  const add = f.map(() => []);
  const push = (i, v, src) => { if (f[i] && v) add[i].push({ src, v }); };
  const sectorOf = (u) => company(ctx, u).sector;

  f.forEach((u, i) => {
    if (!u) return;
    const [L, R] = neighbors(f, i);
    switch (u.cid) {
      case 'steel':
        if (R && sectorOf(R) === 'industry') push(i + 1, val(ctx, u, 'right'), 'steel');
        break;
      case 'rail':
        if (L) push(i - 1, val(ctx, u, 'neighbors'), 'rail');
        if (R) push(i + 1, val(ctx, u, 'neighbors'), 'rail');
        break;
      case 'coal': {
        const n = [L, R].filter((x) => x && sectorOf(x) === 'industry').length;
        push(i, n * val(ctx, u, 'perAdjIndustry'), 'coal');
        break;
      }
      case 'manufacture': {
        const n = [L, R].filter(Boolean).length;
        push(i, n * val(ctx, u, 'perAdj'), 'manufacture');
        break;
      }
      case 'oil':
        if (eco.I >= lim(ctx, u, 'priceAtLeast')) push(i, val(ctx, u, 'self'), 'oil');
        break;
      case 'holding':
        f.forEach((o, j) => { if (o && j !== i && sectorOf(o) === 'industry') push(j, val(ctx, u, 'otherIndustry'), 'holding'); });
        break;
      case 'logistics':
        if (L && R && sectorOf(L) !== sectorOf(R)) {
          const v = val(ctx, u, 'trio');
          push(i - 1, v, 'logistics'); push(i, v, 'logistics'); push(i + 1, v, 'logistics');
        }
        break;
      case 'chip':
        for (const [n, j] of [[L, i - 1], [R, i + 1]]) {
          if (!n) continue;
          push(j, val(ctx, u, 'neighbors') + (isDigital(ctx, n) ? val(ctx, u, 'digitalExtra') : 0), 'chip');
        }
        break;
      case 'ai': {
        const sum = [L, R].reduce((s, n) => s + (n ? n.growth : 0), 0);
        const raw = Math.floor(sum / 2) * val(ctx, u, 'mult');
        push(i, Math.min(lim(ctx, u, 'max'), raw), 'ai');
        break;
      }
      case 'grid': {
        const n = f.filter((o, j) => o && j !== i && isDigital(ctx, o)).length;
        push(i, n * val(ctx, u, 'perDigital'), 'grid');
        break;
      }
      default:
    }
  });

  // 영구 강화
  if (hasPerk(p, 'scale')) {
    const inds = f.map((u, i) => (u && sectorOf(u) === 'industry' ? i : -1)).filter((i) => i >= 0);
    if (inds.length >= perkVal(ctx, 'scale', 'minIndustry')) inds.forEach((i) => push(i, perkVal(ctx, 'scale', 'industryBonus'), 'scale'));
  }
  if (hasPerk(p, 'vertical')) {
    for (let i = 0; i < f.length - 1; i++) {
      const a = f[i], b = f[i + 1];
      if (!a || !b) continue;
      const pair = new Set([sectorOf(a), sectorOf(b)]);
      if (pair.has('industry') && pair.has('commodity')) {
        const v = perkVal(ctx, 'vertical', 'pairBonus');
        push(i, v, 'vertical'); push(i + 1, v, 'vertical');
      }
    }
  }
  if (hasPerk(p, 'network')) {
    const digs = f.map((u, i) => (u && isDigital(ctx, u) ? i : -1)).filter((i) => i >= 0);
    digs.forEach((i) => push(i, (digs.length - 1) * perkVal(ctx, 'network', 'perOtherDigital'), 'network'));
  }
  if (hasPerk(p, 'globalnet')) {
    const secs = new Set(f.filter(Boolean).map(sectorOf));
    if (secs.size === 3) f.forEach((u, i) => push(i, perkVal(ctx, 'globalnet', 'allBonus'), 'globalnet'));
  }
  // 이번 라운드 주문의 계열 보너스
  f.forEach((u, i) => { if (u) push(i, p.roundFx.sectorBonus[sectorOf(u)], 'order'); });
  // 캐릭터
  const cv = charVals(ctx, p);
  if (p.character === 'commodity_trader' && cv.commodityBonus && eco.I >= cv.priceAtLeast) {
    f.forEach((u, i) => { if (u && sectorOf(u) === 'commodity') push(i, cv.commodityBonus, 'commodity_trader'); });
  }
  if (p.character === 'monopolist') {
    const counts = {};
    f.forEach((u) => { if (u && !u.golden) counts[u.cid] = (counts[u.cid] ?? 0) + 1; });
    let left = cv.count;
    f.forEach((u, i) => {
      if (left > 0 && u && !u.golden && counts[u.cid] >= 2) { push(i, cv.bonus, 'monopolist'); left -= 1; }
    });
  }
  return add;
}

function strongestIndex(values, field) {
  let best = -1;
  field.forEach((u, i) => { if (u && (best < 0 || values[i] > values[best])) best = i; });
  return best; // 동률이면 왼쪽 우선
}

/** FR-29: 두 플레이어의 시장별 최종 경쟁력과 단계별 내역 */
export function computePowers(ctx, state, eco) {
  const mods = ctx.rules.regimeSectorMods[String(eco.regime)];
  const res = state.players.map((p) => {
    const rows = p.field.map((u) => {
      if (!u) return null;
      const c = company(ctx, u);
      const base = c.power * (u.golden ? 2 : 1);
      return { uid: u.uid, cid: u.cid, base, growth: u.growth, regime: mods[c.sector], support: 0, supportSrc: [], hedge: 0, strongest: 0, final: 0 };
    });
    const sup = supportBonuses(ctx, p, eco);
    rows.forEach((row, i) => { if (row) { row.supportSrc = sup[i]; row.support = sup[i].reduce((s, x) => s + x.v, 0); } });
    return rows;
  });
  // 단계 4: 맞은편 헤지펀드 교란
  for (const me of [0, 1]) {
    const opp = state.players[1 - me];
    res[me].forEach((row, i) => {
      const h = opp.field[i];
      if (row && h && h.cid === 'hedge' && row.base + row.growth >= lim(ctx, h, 'threshold')) row.hedge = -val(ctx, h, 'disrupt');
    });
  }
  // 단계 5: 최강 기업 교란 (단계 4 이후 값 기준, 동률 왼쪽)
  for (const me of [0, 1]) {
    const attacker = state.players[1 - me];
    const rows = res[me];
    const pre = rows.map((r) => (r ? r.base + r.growth + r.regime + r.support + r.hedge : 0));
    const si = strongestIndex(pre, state.players[me].field);
    if (si >= 0) {
      let hit = attacker.roundFx.strongestHits.reduce((s, x) => s + x, 0);
      if (attacker.roundFx.halveStrongest) {
        const v = Math.max(0, pre[si]);
        hit += v - Math.floor(v / 2);
      }
      rows[si].strongest = -hit;
    }
    rows.forEach((r, i) => { if (r) r.final = Math.max(0, pre[i] + r.strongest); });
  }
  return res;
}

/** 결산 전체를 순수 계산 */
export function computeRound(ctx, state) {
  const eco = computeEconomy(ctx, state);
  const powers = computePowers(ctx, state, eco);
  const n = ctx.rules.fieldSize;
  const markets = [];
  const wins = [0, 0];
  for (let i = 0; i < n; i++) {
    const a = powers[0][i]?.final ?? 0;
    const b = powers[1][i]?.final ?? 0;
    const w = a > b ? 0 : b > a ? 1 : null;
    if (w !== null) wins[w] += 1;
    markets.push({ a, b, winner: w });
  }
  const players = state.players.map((p, me) => {
    const cv = charVals(ctx, p);
    const oppWins = wins[1 - me];
    const raw = ctx.rules.combatDamagePerWin * Math.max(0, oppWins - wins[me]);
    // 전투 방어
    const combatDef = [];
    p.field.forEach((u, i) => {
      if (u?.cid !== 'insurance') return;
      const lostAdj = [i - 1, i + 1].some((j) => p.field[j] && markets[j].winner === 1 - me);
      if (lostAdj) combatDef.push({ src: 'insurance', v: val(ctx, u, 'combatDef') });
    });
    if (hasPerk(p, 'safety')) combatDef.push({ src: 'safety', v: perkVal(ctx, 'safety', 'combatDef') });
    if (p.character === 'insurer') combatDef.push({ src: 'insurer', v: cv.combatDef });
    const cDef = combatDef.reduce((s, x) => s + x.v, 0);
    const combatDamage = Math.max(0, raw - cDef);
    // 물가 방어 (조건은 방어 전 공통 I 기준)
    const priceDef = [];
    const secCount = (s) => p.field.filter((u) => u && company(ctx, u).sector === s).length;
    p.field.forEach((u) => {
      if (!u) return;
      if (u.cid === 'gold') priceDef.push({ src: 'gold', v: val(ctx, u, 'priceDef') });
      if (u.cid === 'grain' && eco.I >= lim(ctx, u, 'priceAtLeast')) priceDef.push({ src: 'grain', v: val(ctx, u, 'priceDef') });
      if (u.cid === 'grid') priceDef.push({ src: 'grid', v: val(ctx, u, 'priceDef') });
    });
    p.field.forEach((u, i) => {
      if (u?.cid !== 'reserve') return;
      const [L, R] = neighbors(p.field, i);
      if (L && R && company(ctx, L).sector !== company(ctx, R).sector) priceDef.push({ src: 'reserve', v: val(ctx, u, 'priceDef') });
    });
    if (hasPerk(p, 'gold_standard')) priceDef.push({ src: 'gold_standard', v: perkVal(ctx, 'gold_standard', 'priceDef') });
    if (hasPerk(p, 'stockpile')) priceDef.push({ src: 'stockpile', v: Math.min(ctx.perks.stockpile.limits.max, secCount('commodity') * perkVal(ctx, 'stockpile', 'perCommodity')) });
    if (hasPerk(p, 'target') && eco.regime === -1) priceDef.push({ src: 'target', v: perkVal(ctx, 'target', 'tightPriceDef') });
    if (hasPerk(p, 'scarcity') && eco.I >= ctx.perks.scarcity.limits.priceAtLeast) priceDef.push({ src: 'scarcity', v: perkVal(ctx, 'scarcity', 'priceDef') });
    if (p.character === 'central_bank' && cv.tightPriceDef && eco.regime === -1) priceDef.push({ src: 'central_bank', v: cv.tightPriceDef });
    if ((p.character === 'insurer' || p.character === 'commodity_trader') && cv.priceDef) priceDef.push({ src: p.character, v: cv.priceDef });
    if (p.roundFx.priceDef) priceDef.push({ src: 'order', v: p.roundFx.priceDef });
    const pDef = priceDef.reduce((s, x) => s + x.v, 0);
    const priceDamage = Math.max(1, eco.I - pDef);
    return { wins: wins[me], raw, combatDef, combatDamage, priceDef, priceDamage, lifeBefore: p.life, lifeAfterRaw: p.life - combatDamage - priceDamage };
  });
  return { eco, powers, markets, players };
}

/** 결산 성장과 다음 라운드 보상 계산 (FR-31) */
function computeGrowthAndRewards(ctx, state, calc) {
  const { eco, markets } = calc;
  return state.players.map((p, me) => {
    const growth = [];
    const sectorOf = (u) => company(ctx, u).sector;
    const won = (i) => markets[i].winner === me;
    p.field.forEach((u, i) => {
      if (!u) return;
      if (u.cid === 'auto' && won(i)) growth.push({ uid: u.uid, v: eco.regime === 1 ? val(ctx, u, 'easingWinGrowth') : val(ctx, u, 'winGrowth'), src: 'auto' });
      if (u.cid === 'holding') {
        p.field.forEach((o, j) => {
          if (o && j !== i && sectorOf(o) === 'industry' && won(j)) growth.push({ uid: o.uid, v: val(ctx, u, 'winGrowth'), src: 'holding' });
        });
      }
    });
    const carry = Math.min(ctx.rules.carryMax, p.gold);
    const gold = [{ src: 'carry', v: carry }];
    let freeRefresh = 0;
    let guarantee = false;
    p.field.forEach((u, i) => {
      if (!u) return;
      switch (u.cid) {
        case 'bank': gold.push({ src: 'bank', v: val(ctx, u, 'nextGold') }); break;
        case 'development': gold.push({ src: 'development', v: val(ctx, u, 'nextGold') }); break;
        case 'commodity': if (eco.I >= lim(ctx, u, 'priceAtLeast')) gold.push({ src: 'commodity', v: val(ctx, u, 'nextGold') }); break;
        case 'crypto': if (p.counters.purchases >= lim(ctx, u, 'purchasesAtLeast')) gold.push({ src: 'crypto', v: val(ctx, u, 'nextGold') }); break;
        case 'stable': gold.push({ src: 'stable', v: val(ctx, u, 'nextGold') + (eco.regime === 0 ? val(ctx, u, 'balancedExtra') : 0) }); break;
        case 'mining': {
          const adj = neighbors(p.field, i).some((n) => n && sectorOf(n) === 'commodity');
          gold.push({ src: 'mining', v: adj ? val(ctx, u, 'adjCommodityGold') : val(ctx, u, 'nextGold') });
          break;
        }
        case 'investment': freeRefresh += val(ctx, u, 'freeRefresh'); guarantee = true; break;
        default:
      }
    });
    if (hasPerk(p, 'expansion') && eco.regime === 1) gold.push({ src: 'expansion', v: perkVal(ctx, 'expansion', 'easingGold') });
    if (hasPerk(p, 'globalnet') && new Set(p.field.filter(Boolean).map(sectorOf)).size === 3) gold.push({ src: 'globalnet', v: perkVal(ctx, 'globalnet', 'nextGold') });
    if (p.character === 'commercial_bank') {
      const cv = charVals(ctx, p);
      if (carry >= cv.carryAtLeast) gold.push({ src: 'commercial_bank', v: cv.gold });
    }
    return { growth, gold, nextGold: gold.reduce((s, x) => s + x.v, 0), freeRefresh, guarantee };
  });
}

/** FR-32 */
export function judge(ctx, state, lifeRaw) {
  const dead = lifeRaw.map((l) => l <= 0);
  if (dead[0] || dead[1]) {
    if (dead[0] && dead[1]) {
      if (lifeRaw[0] === lifeRaw[1]) return { winner: null, reason: 'double_bankrupt_draw' };
      return { winner: lifeRaw[0] > lifeRaw[1] ? 0 : 1, reason: 'double_bankrupt' };
    }
    return { winner: dead[0] ? 1 : 0, reason: 'bankrupt' };
  }
  if (state.round >= ctx.rules.maxRound) {
    if (lifeRaw[0] === lifeRaw[1]) return { winner: null, reason: 'round_limit_draw' };
    return { winner: lifeRaw[0] > lifeRaw[1] ? 0 : 1, reason: 'round_limit' };
  }
  return null;
}

/** 결산을 상태에 반영. 반환값은 history 항목. */
export function applyResolve(ctx, state, events) {
  state.phase = 'resolve';
  const calc = computeRound(ctx, state);
  const rewards = computeGrowthAndRewards(ctx, state, calc);
  state.players.forEach((p, me) => {
    const pc = calc.players[me];
    p.life = pc.lifeAfterRaw;
    p.stats.priceDamage += pc.priceDamage;
    p.stats.combatDamage += pc.combatDamage;
    const rw = rewards[me];
    for (const g of rw.growth) {
      const u = p.field.find((x) => x && x.uid === g.uid);
      if (u) u.growth += g.v;
    }
    p.nextGold = rw.nextGold;
    p.nextFreeRefresh = rw.freeRefresh;
    p.nextRefreshGuarantee = rw.guarantee;
  });
  const lifeRaw = state.players.map((p) => p.life);
  const result = judge(ctx, state, lifeRaw);
  state.players.forEach((p) => {
    p.life = Math.max(0, p.life); // 표시값 보정은 판정 이후
    p.lastResolved = { round: state.round, life: p.life, era: p.era, field: structuredClone(p.field) };
  });
  const entry = {
    round: state.round,
    eco: calc.eco,
    markets: calc.markets,
    powers: calc.powers,
    players: calc.players.map((pc, me) => ({ ...pc, lifeAfter: state.players[me].life, growth: rewards[me].growth, nextGold: rewards[me].gold })),
    result,
  };
  state.history.push(entry);
  events.push({ type: 'resolve', round: state.round });
  if (result) {
    state.result = { ...result, round: state.round };
    state.phase = 'ended';
    events.push({ type: 'gameEnd', ...state.result });
  }
  return entry;
}

/** 무작위 배치 기업 하나 (플레이어 effect 스트림). 없으면 null */
export function randomFieldUnit(state, p) {
  const units = p.field.filter(Boolean);
  if (!units.length) return null;
  return units[randInt(state.rng.players[p.id].effect, units.length)];
}
