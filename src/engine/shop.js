// FR-08~14, FR-16: 공유 재고, 시대별 추첨, 상점 갱신/반환.
// 재고 보존식: pool + 양측 shop 예약 + 양측 소유(일반 1, 황금 3) = ctx.totalCopies.

import { pickWeighted } from './rng.js';

export function slotsFor(ctx, era) {
  return ctx.rules.slotsByEra[era - 1];
}

function eraStock(ctx, pool, era) {
  return ctx.companiesByEra[era - 1].reduce((n, id) => n + pool[id], 0);
}

function drawFromEra(ctx, pool, stream, era) {
  const ids = ctx.companiesByEra[era - 1];
  const i = pickWeighted(stream, ids.map((id) => pool[id]));
  if (i < 0) return null;
  pool[ids[i]] -= 1;
  return ids[i];
}

/** FR-09: 현재 시대 이하, 재고가 있는 시대만 정규화 후 기업별 남은 복제 수에 비례. 재고 없으면 null. */
export function drawNormal(ctx, pool, stream, playerEra) {
  const weights = ctx.rules.eraWeights[playerEra - 1].map((w, i) => (eraStock(ctx, pool, i + 1) > 0 ? w : 0));
  const ei = pickWeighted(stream, weights);
  if (ei < 0) return null;
  return drawFromEra(ctx, pool, stream, ei + 1);
}

/** 지정 시대에서 보장 추첨. 재고가 없으면 일반 추첨. */
export function drawGuaranteedEra(ctx, pool, stream, playerEra, era) {
  if (eraStock(ctx, pool, era) > 0) return drawFromEra(ctx, pool, stream, era);
  return drawNormal(ctx, pool, stream, playerEra);
}

/** 최고 가용 시대(현재 시대 이하 중 재고가 있는 가장 높은 시대) 보장 추첨. */
export function drawHighestAvailable(ctx, pool, stream, playerEra) {
  for (let e = playerEra; e >= 1; e--) {
    if (eraStock(ctx, pool, e) > 0) return drawFromEra(ctx, pool, stream, e);
  }
  return null;
}

export function returnShop(state, player) {
  for (const cid of player.shop) if (cid) state.pool[cid] += 1;
  player.shop = [];
}

/**
 * 상점 전체 재추첨. guarantee: null | 'highest' | { era }
 */
export function rollShop(ctx, state, player, guarantee = null) {
  returnShop(state, player);
  const stream = state.rng.players[player.id].shop;
  const n = slotsFor(ctx, player.era);
  const shop = [];
  for (let i = 0; i < n; i++) {
    let cid;
    if (i === 0 && guarantee === 'highest') cid = drawHighestAvailable(ctx, state.pool, stream, player.era);
    else if (i === 0 && guarantee && guarantee.era) cid = drawGuaranteedEra(ctx, state.pool, stream, player.era, guarantee.era);
    else cid = drawNormal(ctx, state.pool, stream, player.era);
    shop.push(cid);
  }
  player.shop = shop;
}

export function inventoryTotal(state) {
  let n = 0;
  for (const k in state.pool) n += state.pool[k];
  for (const p of state.players) {
    for (const cid of p.shop) if (cid) n += 1;
    for (const u of [...p.field, ...p.bench]) if (u) n += u.golden ? 3 : 1;
  }
  return n;
}

export function inventoryByCompany(state) {
  const m = { ...state.pool };
  for (const p of state.players) {
    for (const cid of p.shop) if (cid) m[cid] += 1;
    for (const u of [...p.field, ...p.bench]) if (u) m[u.cid] += u.golden ? 3 : 1;
  }
  return m;
}
