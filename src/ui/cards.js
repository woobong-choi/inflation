// 카드 렌더링 (FR-40, FR-42). 원화 대신 계열 색·문자·아이콘과 카드 텍스트만으로 구별 가능해야 한다.

import { h, ROMAN } from './dom.js';
import { art } from './assets.js';

export function sectorInfo(catalog, sector) {
  return catalog.sectors[sector];
}

/** unit: { cid, golden, growth } 또는 cid 문자열 */
export function companyCard(catalog, unit, { size = 'md', price = null, onClick, selected = false, disabled = false, title, extraClass = '' } = {}) {
  const u = typeof unit === 'string' ? { cid: unit, golden: false, growth: 0 } : unit;
  const c = catalog.companies.find((x) => x.id === u.cid);
  const sec = sectorInfo(catalog, c.sector);
  const base = c.power * (u.golden ? 2 : 1);
  const value = base + (u.growth ?? 0);
  const cls = ['card', `card-${size}`, `sector-${c.sector}`, u.golden ? 'golden' : '', selected ? 'selected' : '', extraClass].filter(Boolean).join(' ');
  // 구성: 일러스트 창(경쟁력 인장·시대 표식 겹침) → 이름 띠 → 계열 → 효과 → 가격. catalog.assets는 main.js가 붙인다.
  const body = [
    h('div', { class: 'card-window' },
      art(catalog.assets, 'companies', c.id, { cls: 'card-art', glyph: sec.glyph }),
      h('div', { class: 'card-seal', title: '현재 경쟁력 (기본 + 영구 성장)' },
        h('b', null, value),
        size !== 'lg' ? null : u.growth ? h('small', null, `기본 ${base}·성장 +${u.growth}`) : h('small', null, u.golden ? '황금' : '경쟁력')),
      u.growth && size !== 'lg' ? h('span', { class: 'card-growth', title: `기본 ${base} · 영구 성장 +${u.growth}` }, `+${u.growth}`) : null,
      h('span', { class: 'card-era' }, `ERA ${ROMAN[c.era - 1]}`)),
    h('div', { class: 'card-name' }, c.name),
    h('div', { class: 'card-head' },
      h('span', { class: 'card-sector', title: sec.name }, h('span', { class: 'glyph', 'aria-hidden': 'true' }, sec.glyph), size === 'lg' ? sec.name : (sec.short ?? sec.name))),
    h('p', { class: 'card-effect' }, u.golden ? c.golden : c.effect),
    price !== null ? h('div', { class: 'card-price' }, h('i', { class: 'coin', 'aria-hidden': 'true' }), `인수 ${price}G`) : null,
  ];
  if (onClick) {
    return h('button', { class: cls, onClick, 'aria-pressed': selected ? 'true' : null, disabled: disabled || null, title: title ?? `${c.name}: ${u.golden ? c.golden : c.effect}` }, body);
  }
  return h('div', { class: cls, title: title ?? null }, body);
}

export function rewardCard(catalog, cand, { onClick, selected = false } = {}) {
  const list = cand.kind === 'order' ? catalog.orders : catalog.perks;
  const r = list.find((x) => x.id === cand.id);
  const kind = cand.kind === 'order' ? '일회성 주문' : '영구 강화';
  return h(onClick ? 'button' : 'div', { class: `card card-lg reward kind-${cand.kind} ${selected ? 'selected' : ''}`, onClick: onClick ?? null },
    h('div', { class: 'card-window' },
      art(catalog.assets, 'rewards', r.id, { cls: 'card-art reward-art', glyph: cand.kind === 'order' ? '✦' : '◎' }),
      h('span', { class: 'card-kind-badge', 'aria-hidden': 'true' }, cand.kind === 'order' ? '✦' : '∞'),
      h('span', { class: 'card-era' }, `ERA ${ROMAN[r.era - 1]}`)),
    h('div', { class: 'card-name' }, r.name),
    h('div', { class: 'card-head' }, h('span', { class: 'card-sector' }, kind)),
    h('p', { class: 'card-effect big' }, r.effect),
    h('p', { class: 'card-story' }, r.story));
}

export function emptySlot(label, { onClick, selected = false, hint = '', size = 'md' } = {}) {
  return h(onClick ? 'button' : 'div', { class: `slot-empty card-${size} ${selected ? 'selected' : ''}`, onClick: onClick ?? null, 'aria-label': label },
    h('span', null, hint || label));
}

/** 확대 보기 (FR-40): 일반·황금 효과와 경제 이야기 */
export function zoomPanel(catalog, cid) {
  const c = catalog.companies.find((x) => x.id === cid);
  const sec = sectorInfo(catalog, c.sector);
  return h('div', { class: 'zoom' },
    companyCard(catalog, { cid, golden: false, growth: 0 }, { size: 'lg' }),
    h('div', { class: 'zoom-text' },
      h('h3', null, c.name),
      h('p', { class: 'muted' }, `${sec.name} · ERA ${ROMAN[c.era - 1]} · 기본 경쟁력 ${c.power} (황금 ${c.power * 2})`),
      h('dl', null,
        h('dt', null, '일반'), h('dd', null, c.effect),
        h('dt', null, '황금'), h('dd', null, c.golden)),
      h('p', { class: 'story' }, c.story),
      h('p', { class: 'disclaimer' }, '게임 효과는 경제 현상을 단순화한 것이며, 현실에서 같은 효과를 보장하지 않습니다.')));
}
