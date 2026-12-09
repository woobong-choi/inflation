// 카탈로그 색인. 엔진은 catalog.json을 직접 import하지 않고 호출자가 넘긴 객체를 사용한다
// (Node: fs로 읽음 / 브라우저: 빌드가 인라인). 카드 수치의 단일 원본은 content/catalog.json이다.

export function createContext(catalog) {
  const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
  const companies = byId(catalog.companies);
  const orders = byId(catalog.orders);
  const perks = byId(catalog.perks);
  const characters = byId(catalog.characters);
  const companiesByEra = [1, 2, 3, 4].map((e) => catalog.companies.filter((c) => c.era === e).map((c) => c.id));
  return {
    catalog,
    rules: catalog.rules,
    companies,
    orders,
    perks,
    characters,
    companiesByEra,
    totalCopies: catalog.companies.reduce((n, c) => n + catalog.rules.copiesByEra[c.era - 1], 0),
  };
}

/** 황금이면 명시 능력 수치 2배. 조건·상한(limits)은 배가하지 않는다 (FR-20). */
export function val(ctx, unit, key) {
  const v = ctx.companies[unit.cid].values?.[key] ?? 0;
  return unit.golden ? v * 2 : v;
}

export function lim(ctx, unit, key) {
  return ctx.companies[unit.cid].limits?.[key];
}

export function company(ctx, unit) {
  return ctx.companies[unit.cid];
}

export function isDigital(ctx, unit) {
  // 디지털 기업 = ERA IV 기업 [해석: PRD는 별도 정의 없음]
  return ctx.companies[unit.cid].era === 4;
}

export function charVals(ctx, player) {
  const ch = ctx.characters[player.character];
  return ch ? ch.eraValues[player.era - 1] : {};
}

export function hasPerk(player, id) {
  return player.perks.includes(id);
}

export function perkVal(ctx, id, key) {
  return ctx.perks[id].values[key];
}

export function clip(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}
