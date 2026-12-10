// 타이틀, 캐릭터 선택, 교대 화면 (FR-01, FR-37, FR-38)

import { h, ROMAN } from './dom.js';
import { art } from './assets.js';

export function renderTitle(app) {
  const { catalog, settings } = app;
  const logoUrl = catalog.assets?.art?.branding?.logo;
  return h('main', { class: 'screen title-screen', style: { '--title-art': artUrl(catalog, 1) } },
    h('header', { class: 'title-hero' },
      // 로고 그림(장식) + 같은 글자의 텍스트(화면 낭독·로딩 실패 대비). 그림이 보이면 텍스트는 시각적으로 숨긴다.
      h('h1', { class: `wordmark ${logoUrl ? 'has-logo' : ''}` },
        logoUrl ? art(catalog.assets, 'branding', 'logo', { cls: 'logo-art' }) : null,
        h('span', { class: 'wm-text' }, 'INFLATION')),
      h('p', { class: 'tagline' }, 'The Evolution of Capital'),
      h('p', { class: 'lede' }, '시대는 변하고, 자본은 진화한다. 그러나 위기는 끝나지 않는다.')),
    h('ol', { class: 'era-timeline', 'aria-label': '네 개의 경제 시대' },
      catalog.eras.map((e) => h('li', { style: { '--era': e.color, '--banner-art': artUrl(catalog, e.id) } },
        h('span', { class: 'era-num' }, `ERA ${ROMAN[e.id - 1]}`),
        h('span', { class: 'era-name' }, e.name),
        h('span', { class: 'era-years' }, e.years)))),
    h('nav', { class: 'title-menu' },
      h('button', { class: 'btn primary big', onClick: () => app.startGame('ai') }, 'AI와 대결하기'),
      h('button', { class: 'btn big', onClick: () => app.startGame('local') }, '한 화면에서 둘이 대결하기'),
      h('button', { class: 'btn big', onClick: () => app.startTutorial(0) }, '튜토리얼'),
      h('button', { class: 'btn big', onClick: () => app.go('codex') }, '경제 도감')),
    h('div', { class: 'title-settings' },
      h('label', null, h('input', { type: 'checkbox', checked: settings.get('muted') || null, onChange: (e) => { settings.set('muted', e.target.checked); app.render(); } }), ' 소리 끄기'),
      h('label', null, h('input', { type: 'checkbox', checked: settings.get('reduceMotion') || null, onChange: (e) => { settings.set('reduceMotion', e.target.checked); app.applyMotion(); app.render(); } }), ' 연출 줄이기')),
    h('p', { class: 'fineprint' }, '게임 속 효과는 경제사를 단순화한 것이며 투자 조언이 아닙니다.'));
}

export function renderSelect(app) {
  const s = app.session;
  const v = s.view();
  const { catalog } = app;
  const local = s.mode === 'local';
  return h('main', { class: 'screen select-screen' },
    h('header', { class: 'screen-head' },
      h('h2', null, local ? `플레이어 ${v.pid + 1}: 경제 주체를 고르세요` : '경제 주체를 고르세요'),
      h('p', { class: 'muted' }, '세 후보 중 하나를 고릅니다. 능력은 시대가 발전할 때마다 새 능력으로 바뀝니다.'),
      h('button', { class: 'btn ghost', onClick: () => app.toTitle() }, '타이틀로')),
    h('div', { class: 'character-row' },
      v.me.candidates.map((id) => {
        const c = catalog.characters.find((x) => x.id === id);
        return h('article', { class: 'character-card' },
          h('div', { class: 'character-head' },
            portrait(app, id, 1, 'lg'),
            h('div', null, h('h3', null, c.name), h('p', { class: 'role' }, c.role))),
          h('p', { class: 'story' }, c.story),
          c.strategy ? h('p', { class: 'strategy' }, h('b', null, '추천 전략 '), c.strategy) : null,
          h('ol', { class: 'evolution', 'aria-label': '시대별 능력' },
            c.effects.map((t, i) => h('li', null, h('span', { class: 'era-tag' }, `ERA ${ROMAN[i]}`), t))),
          h('button', { class: 'btn primary', onClick: () => app.act({ type: 'selectCharacter', characterId: id }) }, `${c.name} 선택`));
      })));
}

export function renderHandoff(app) {
  const s = app.session;
  const to = s.handoff.to + 1;
  return h('main', { class: 'screen handoff-screen' },
    h('div', { class: 'handoff-box' },
      h('h2', null, `플레이어 ${to} 차례`),
      h('p', null, `화면을 플레이어 ${to}에게 넘겨 주세요. 확인을 누르면 플레이어 ${to}의 정보가 표시됩니다.`),
      h('button', { class: 'btn primary big', autofocus: true, onClick: () => app.confirmHandoff() }, `플레이어 ${to} 확인`),
      h('button', { class: 'btn ghost', onClick: () => app.toTitle() }, '타이틀로')));
}

/** 시대 배경 그림을 CSS 변수용 url()로 (없으면 none) */
function artUrl(catalog, era) {
  const url = catalog.assets?.art?.eras?.[String(era)];
  return url ? `url("${url.replace(/"/g, '%22')}")` : 'none';
}

/** 경제 주체 초상: 같은 도안에 시대별 색 테두리와 시대 수만큼의 장식 점 (FR-42 시대별 외형 변화) */
export function portrait(app, id, era, size = 'md') {
  const color = app.catalog.eras[era - 1].color;
  return h('span', { class: `portrait portrait-${size}`, style: { '--era': color }, title: `ERA ${ROMAN[era - 1]}` },
    art(app.catalog.assets, 'characters', id, { glyph: '◉' }),
    h('span', { class: 'pips', 'aria-hidden': 'true' }, Array.from({ length: era }, () => h('i'))));
}
