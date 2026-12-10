// FR-40: 경제 도감 68항목. 검색·유형·시대 필터. 게임 효과와 실제 경제 설명을 구분해 보여준다.

import { h, ROMAN } from './dom.js';
import { companyCard } from './cards.js';
import { art } from './assets.js';

const KINDS = [['all', '전체'], ['company', '기업'], ['character', '경제 주체'], ['order', '주문'], ['perk', '영구 강화']];

export function codexEntries(catalog) {
  return [
    ...catalog.companies.map((x) => ({ kind: 'company', ...x })),
    ...catalog.characters.map((x) => ({ kind: 'character', era: null, effect: x.effects.join(' / '), ...x })),
    ...catalog.orders.map((x) => ({ ...x, kind: 'order' })),
    ...catalog.perks.map((x) => ({ ...x, kind: 'perk' })),
  ];
}

// 검색 입력창은 다시 만들지 않는다: 매 입력마다 화면 전체를 교체하면 한글 입력기 조합이 끊긴다.
// 입력 때는 결과 영역(.codex-results)과 개수만 제자리 교체한다.
export function renderCodex(app) {
  const f = app.ui.codex;
  const count = h('p', { class: 'muted codex-count' });
  const results = h('div', { class: 'codex-results' });
  const refresh = () => {
    const { list, view } = codexResults(app);
    count.textContent = `${codexEntries(app.catalog).length}항목 중 ${list.length}개 표시`;
    results.replaceChildren(...view);
  };
  refresh();
  return h('main', { class: 'screen codex-screen' },
    h('header', { class: 'screen-head' },
      h('h2', null, '경제 도감'),
      count,
      h('button', { class: 'btn ghost', onClick: () => app.toTitle() }, '타이틀로')),
    h('div', { class: 'codex-filters' },
      h('input', { type: 'search', placeholder: '이름이나 설명으로 찾기', value: f.q, 'aria-label': '도감 검색',
        onInput: (e) => { f.q = e.target.value; refresh(); } }),
      h('div', { class: 'segmented', role: 'group', 'aria-label': '유형' }, KINDS.map(([k, label]) =>
        h('button', { class: `btn small ${f.kind === k ? 'primary' : ''}`, 'aria-pressed': f.kind === k ? 'true' : 'false', onClick: () => { f.kind = k; app.render(); } }, label))),
      h('div', { class: 'segmented', role: 'group', 'aria-label': '시대' }, [0, 1, 2, 3, 4].map((e) =>
        h('button', { class: `btn small ${f.era === e ? 'primary' : ''}`, 'aria-pressed': f.era === e ? 'true' : 'false', onClick: () => { f.era = e; app.render(); } }, e ? `ERA ${ROMAN[e - 1]}` : '모든 시대')))),
    results);
}

function codexResults(app) {
  const { catalog } = app;
  const f = app.ui.codex;
  const q = f.q.trim().toLowerCase();
  const all = codexEntries(catalog);
  const list = all.filter((e) => (f.kind === 'all' || e.kind === f.kind)
    && (f.era === 0 || e.era === f.era)
    && (!q || [e.name, e.effect, e.story, e.role ?? ''].join(' ').toLowerCase().includes(q)));
  const sel = list.find((e) => e.id === f.sel) ?? list[0] ?? null;
  const view = [
    h('div', { class: 'codex-body' },
      h('ul', { class: 'codex-list' }, list.map((e) => h('li', null,
        h('button', { class: `codex-item ${sel && sel.id === e.id ? 'active' : ''} kind-${e.kind}`, onClick: () => { f.sel = e.id; app.render(); } },
          h('b', null, e.name),
          h('small', null, `${KINDS.find((k) => k[0] === e.kind)[1]}${e.era ? ` · ERA ${ROMAN[e.era - 1]}` : ''}`))))),
      list.length === 0 ? h('p', { class: 'empty' }, '조건에 맞는 항목이 없습니다. 검색어나 필터를 바꿔 보세요.') : null,
      sel ? detail(app, sel) : null),
    f.era ? h('p', { class: 'era-note' }, `ERA ${ROMAN[f.era - 1]} ${catalog.eras[f.era - 1].name} (${catalog.eras[f.era - 1].years}): ${catalog.eras[f.era - 1].history}`) : null,
  ].filter(Boolean);
  return { list, view };
}

function detail(app, e) {
  const kindName = KINDS.find((k) => k[0] === e.kind)[1];
  return h('article', { class: 'codex-detail' },
    e.kind === 'company' ? companyCard(app.catalog, e.id, { size: 'lg' })
      : art(app.catalog.assets, e.kind === 'character' ? 'characters' : 'rewards', e.id, { cls: e.kind === 'character' ? 'codex-art codex-portrait' : 'codex-art', glyph: e.kind === 'character' ? '◉' : e.kind === 'order' ? '✦' : '◎' }),
    h('div', null,
      h('h3', null, e.name),
      h('p', { class: 'muted' }, `${kindName}${e.era ? ` · ERA ${ROMAN[e.era - 1]}` : ''}${e.role ? ` · ${e.role}` : ''}`),
      h('h4', null, '게임 효과'),
      e.kind === 'company'
        ? h('dl', null, h('dt', null, '일반'), h('dd', null, `${e.effect} (기본 경쟁력 ${e.power})`), h('dt', null, '황금'), h('dd', null, `${e.golden} (기본 경쟁력 ${e.power * 2})`))
        : e.kind === 'character'
          ? h('ol', { class: 'evolution' }, e.effects.map((t, i) => h('li', null, h('span', { class: 'era-tag' }, `ERA ${ROMAN[i]}`), t)))
          : h('p', null, e.effect),
      e.strategy ? h('h4', null, '추천 전략') : null,
      e.strategy ? h('p', null, e.strategy) : null,
      h('h4', null, '경제 이야기'),
      h('p', { class: 'story' }, e.story),
      h('p', { class: 'disclaimer' }, '게임 효과는 경제 현상을 단순화한 것입니다. 실제 경제에서 같은 효과를 보장하거나 투자 판단을 제안하지 않습니다.')));
}
