// 앱 진입점: 화면 전환, 행동 전달, 연출 대기열, 튜토리얼 진행.

import { createEngine } from '../engine/index.js';
import { h, ROMAN } from './dom.js';
import { createAudio, createSettings } from './audio.js';
import { Session } from './session.js';
import { renderTitle, renderSelect, renderHandoff } from './screens-entry.js';
import { renderBattle } from './battle.js';
import { rewardModal, eraOverlay, resolveOverlay, renderResult } from './overlays.js';
import { renderCodex } from './codex.js';
import { TUTORIALS } from './tutorial.js';
import { loadAssets } from './assets.js';

// 결산·승패 소리는 행동 반환값이 아니라 연출을 꺼낼 때 낸다 (AI 자동 진행 중의 결산도 포함, FR-43)
const SOUND_FOR = { buy: 'buy', sell: 'sell', refresh: 'refresh', merge: 'merge', reward: 'reward', advance: 'advance' };

async function loadCatalog() {
  const inline = document.getElementById('catalog-data');
  if (inline) return JSON.parse(inline.textContent);
  const res = await fetch('content/catalog.json', { cache: 'no-cache' });
  return res.json();
}

function createApp(catalog, root, assets = { art: {}, audio: null }) {
  // 그림은 화면 전용: 카드 함수들이 catalog.assets로 찾는다 (엔진은 이 속성을 쓰지 않음, 열거되지 않음)
  Object.defineProperty(catalog, 'assets', { value: assets, enumerable: false });
  const settings = createSettings();
  const app = {
    catalog,
    engine: createEngine(catalog),
    settings,
    audio: createAudio(settings, assets.audio),
    screen: 'title',
    session: null,
    tutorial: null, // { index }
    ui: freshUi(),
  };

  function freshUi() {
    return { selected: null, targeting: null, message: '', fresh: null, guaranteed: null, zoom: null, overlay: null, rewardPick: null, reviewPick: [], skipReveal: false, codex: { q: '', kind: 'all', era: 0, sel: null } };
  }

  app.applyMotion = () => document.documentElement.classList.toggle('reduce-motion', !!settings.get('reduceMotion'));

  app.go = (screen) => { app.screen = screen; app.render(); };

  app.toTitle = () => {
    app.seenVitals = {}; // 생존·자금 증감 연출 기준 (경기마다 새로)
    const codex = app.ui.codex;
    app.session = null;
    app.tutorial = null;
    app.ui = freshUi();
    app.ui.codex = codex;
    app.go('title');
  };

  app.startGame = (mode) => {
    app.seenVitals = {}; // 생존·자금 증감 연출 기준 (경기마다 새로)
    app.tutorial = null;
    app.ui = { ...freshUi(), codex: app.ui.codex };
    // ?seed=값 으로 열면 같은 경기를 재현한다 (E2E·버그 재현용). 없으면 시각 기반.
    const fixed = new URLSearchParams(location.search).get('seed');
    app.session = new Session(app.engine, { mode, seed: `${mode}-${fixed ?? Date.now()}` });
    app.go('game');
  };

  app.startTutorial = (index) => {
    app.seenVitals = {}; // 생존·자금 증감 연출 기준 (경기마다 새로)
    const t = TUTORIALS[index];
    app.ui = { ...freshUi(), codex: app.ui.codex };
    app.tutorial = { index };
    app.session = new Session(app.engine, { mode: 'tutorial', state: t.setup(app.engine) });
    app.go('game');
  };

  app.flash = (msg) => { app.ui.message = msg; app.audio.play('error'); };

  app.act = (action) => {
    const r = app.session.act(action);
    if (!r.ok) {
      app.flash(r.error);
    } else {
      app.ui.message = '';
      const own = (r.events ?? []).filter((e) => e.pid === undefined || e.pid === app.session.viewer);
      const cue = own.map((e) => SOUND_FOR[e.type]).find(Boolean);
      if (cue) app.audio.play(cue);
      if (own.some((e) => e.type === 'merge')) app.ui.rewardPick = null;
      // 구매·합성으로 새로 놓인 카드에 짧은 등장 연출
      const placed = own.filter((e) => e.type === 'buy' || e.type === 'merge').at(-1);
      app.ui.fresh = placed?.uid ?? null;
      app.ui.freshKind = placed?.type ?? null; // 'merge'면 황금 합성 연출
      if (own.some((e) => e.type === 'refresh')) app.ui.shopFx = true; // 상점 카드 넘김 연출
      // FR-41: 발전 직후 첫 칸(새 시대 보장 칸)을 기억하고, 그 카드가 팔리거나 갱신되면 강조를 끈다
      const v = app.session.view();
      const g = app.ui.guaranteed;
      if (own.some((e) => e.type === 'advance')) app.ui.guaranteed = { round: v.round, cid: v.me.shop[0] };
      else if (g && (own.some((e) => e.type === 'refresh' || (e.type === 'buy' && e.cid === g.cid)) || v.me.shop[0] !== g.cid || v.round !== g.round)) app.ui.guaranteed = null;
      if (app.tutorial && own.some((e) => e.type === 'risk')) app.tutorial.risked = true;
    }
    app.render();
    return r;
  };

  // 교대 확인: 이전 플레이어의 선택·검토 고르기·확대 등 화면 상태를 남기지 않는다 (FR-37)
  app.confirmHandoff = () => {
    app.session.confirmHandoff();
    app.ui = { ...freshUi(), codex: app.ui.codex };
    app.render();
  };

  app.nextOverlay = () => {
    app.ui.overlay = null;
    app.ui.skipReveal = false;
    app.render();
  };

  app.refocus = (selector) => {
    const el = root.querySelector(selector);
    if (el) { el.focus(); const n = el.value.length; el.setSelectionRange?.(n, n); }
  };

  app.tutorialBanner = () => {
    const t = TUTORIALS[app.tutorial.index];
    const v = app.session.view();
    const done = t.done(v, app.tutorial);
    const step = Math.min(t.step(v, app.tutorial), t.steps.length - 1);
    const last = app.tutorial.index === TUTORIALS.length - 1;
    return h('div', { class: `tutorial-banner ${done ? 'complete' : ''}`, role: 'region', 'aria-label': '튜토리얼' },
      h('div', null,
        h('b', null, `튜토리얼 ${app.tutorial.index + 1}/${TUTORIALS.length}: ${t.title}`),
        h('p', null, done ? '완료했습니다.' : t.steps[step])),
      h('div', { class: 'row' },
        done
          ? h('button', { class: 'btn primary', onClick: () => (last ? app.toTitle() : app.startTutorial(app.tutorial.index + 1)) }, last ? '튜토리얼 마치기' : '다음 시나리오')
          : h('button', { class: 'btn ghost small', onClick: () => (last ? app.toTitle() : app.startTutorial(app.tutorial.index + 1)) }, '건너뛰기'),
        h('button', { class: 'btn ghost small', onClick: () => app.toTitle() }, '타이틀로')));
  };

  function renderGame() {
    const s = app.session;
    // 결산 연출은 교대 화면보다 먼저: 마지막으로 투자한 플레이어가 결과를 본 뒤 화면을 넘긴다
    if (!app.ui.overlay) {
      app.ui.overlay = s.shiftQueue() ?? null;
      const it = app.ui.overlay;
      if (it?.type === 'resolve') app.audio.play('resolve');
      if (it?.type === 'end' && !app.tutorial) {
        const w = s.state.result?.winner;
        app.audio.play(w === null || w === undefined ? 'resolve' : s.mode === 'local' || w === s.viewer ? 'win' : 'lose');
      }
    }
    const item = app.ui.overlay;
    if (s.handoff && !item) return renderHandoff(app);
    if (item?.type === 'end') {
      if (app.tutorial) { app.ui.overlay = null; return renderGame(); }
      return renderResult(app);
    }
    const v = s.view();
    if (v.phase === 'select') return renderSelect(app);
    if (v.phase === 'ended' && !item) return renderResult(app);
    const screen = renderBattle(app);
    let layer = null;
    if (item?.type === 'resolve') layer = resolveOverlay(app, item);
    else if (item?.type === 'era') layer = eraOverlay(app, item);
    if (!layer && item) { app.ui.overlay = null; return renderGame(); }
    if (!layer && v.me.pendingReward) layer = rewardModal(app, v);
    return layer ? h('div', { class: 'stack' }, screen, layer) : screen;
  }

  app.render = () => {
    let el;
    try {
      if (app.screen === 'title') el = renderTitle(app);
      else if (app.screen === 'codex') el = renderCodex(app);
      else el = renderGame();
    } catch (err) {
      console.error(err);
      el = h('main', { class: 'screen error-screen' }, h('h2', null, '화면을 그리는 중 문제가 생겼습니다'), h('pre', null, String(err?.stack ?? err)), h('button', { class: 'btn', onClick: () => app.toTitle() }, '타이틀로'));
    }
    root.replaceChildren(el);
    app.ui.shopFx = false;
    app.ui.fresh = null; // 등장 연출은 한 번만 (이후 다시 그리기에서 반복하지 않음)
    const af = root.querySelector('[autofocus]');
    if (af) af.focus();
  };

  // 개발·E2E용 훅 (상태를 바꾸지 않는 조회만 제공)
  window.__inflation = { app, ROMAN };
  return app;
}

async function boot() {
  const root = document.getElementById('app');
  try {
    const catalog = await loadCatalog();
    const assets = await loadAssets();
    const app = createApp(catalog, root, assets);
    app.applyMotion();
    app.render();
  } catch (err) {
    root.textContent = `게임을 불러오지 못했습니다: ${err.message}. 개발 모드에서는 정적 서버로 열어야 합니다 (python -m http.server).`;
  }
}

boot();
