// 메인 전장 (FR-17, FR-18, FR-38). 화면은 view(플레이어 뷰)만 읽고, 모든 변경은 app.act → 엔진으로 보낸다.

import { h, ROMAN, signed, regimeName } from './dom.js';
import { companyCard, emptySlot, zoomPanel } from './cards.js';
import { portrait } from './screens-entry.js';
import { art } from './assets.js';

const MARKETS = ['시장 I', '시장 II', '시장 III', '시장 IV', '시장 V'];

export function renderBattle(app) {
  const s = app.session;
  const v = s.view();
  const reviewing = v.phase === 'review' && v.review?.pending;
  return h('main', { class: `screen battle-screen era-bg-${v.me.era}`, style: { '--era': app.catalog.eras[v.me.era - 1].color, '--era-art': eraArt(app, v.me.era) } },
    topBar(app, v),
    app.tutorial ? app.tutorialBanner() : null,
    h('div', { class: 'battle-grid' },
      h('section', { class: 'board' },
        opponentRow(app, v),
        gauge(app, v),
        fieldRow(app, v),
        selectionBar(app, v),
        h('div', { class: 'lower' }, benchRow(app, v), shopRow(app, v))),
      reviewing ? reviewPanel(app, v) : sidePanel(app, v)),
    h('p', { class: `status ${app.ui.message ? 'error' : ''}`, role: 'status', 'aria-live': 'polite' }, app.ui.message || hintText(app, v)),
    app.ui.zoom ? zoomOverlay(app) : null);
}

function hintText(app, v) {
  if (app.ui.targeting !== null) return '주문을 적용할 내 필드 기업을 고르세요.';
  if (app.ui.selected) return '옮길 칸을 고르거나, 아래에서 판매·합성을 선택하세요.';
  if (v.me.done) return '상대가 투자를 마치기를 기다리는 중입니다.';
  return '상점 카드를 눌러 인수하고, 필드 카드를 눌러 배치를 바꿉니다.';
}

function topBar(app, v) {
  const era = app.catalog.eras[v.me.era - 1];
  const opp = v.opponent;
  const oppChar = app.catalog.characters.find((c) => c.id === opp.character);
  const local = app.session.mode === 'local';
  const fx = vitalsChange(app, v);
  return h('header', { class: 'topbar' },
    h('div', { class: 'hud-me' },
      v.me.character ? portrait(app, v.me.character, v.me.era, 'sm') : null,
      h('div', { class: 'vitals' },
        local ? h('span', { class: 'who' }, `플레이어 ${v.pid + 1}`) : null,
        // 증감 숫자는 CSS 의사 요소(data-delta)로만 그려 텍스트(화면 낭독·검사)에 섞이지 않게 한다
        h('span', { class: `life ${fx.life ?? ''}`, title: '생존 자산', 'data-delta': fx.lifeDelta ? signed(fx.lifeDelta) : null }, h('i', { class: 'ico heart', 'aria-hidden': 'true' }), '생존 ', h('b', null, v.me.life)),
        h('span', { class: `gold ${fx.gold ?? ''}`, title: '투자 자금', 'data-delta': fx.goldDelta ? signed(fx.goldDelta) : null }, h('i', { class: 'ico coin', 'aria-hidden': 'true' }), '자금 ', h('b', null, `${v.me.gold}G`)))),
    h('div', { class: 'round' }, h('b', null, `R${v.round}`), h('span', null, `ERA ${ROMAN[v.me.era - 1]} ${era.name}`)),
    h('div', { class: 'opp-summary' },
      h('div', { class: 'opp-text' },
        h('span', null, `상대 ${oppChar ? oppChar.name : ''}`),
        opp.lastResolved ? h('span', null, `직전 생존 ${opp.lastResolved.life} · ERA ${ROMAN[opp.lastResolved.era - 1]}`) : h('span', { class: 'muted' }, '첫 결산 전')),
      oppChar ? portrait(app, oppChar.id, opp.lastResolved?.era ?? 1, 'sm') : null),
    h('div', { class: 'top-actions' },
      h('button', { class: 'btn ghost small', 'aria-pressed': app.settings.get('muted') ? 'true' : 'false', onClick: () => { app.settings.set('muted', !app.settings.get('muted')); app.render(); } }, app.settings.get('muted') ? '소리 켜기' : '소리 끄기'),
      h('button', { class: 'btn ghost small', onClick: () => { if (confirm('경기를 끝내고 타이틀로 돌아갈까요? 진행 중인 경기는 저장되지 않습니다.')) app.toTitle(); } }, '타이틀로')));
}

/** 연출 전용: 지난번 이 플레이어 화면에서 본 생존·자금과 비교해 한 번만 증감 표시 (상태와 무관, 플레이어별 기억) */
function vitalsChange(app, v) {
  const seen = (app.seenVitals ??= {});
  // 결산·시대 전환 연출이 위에 떠 있는 동안은 비교하지 않는다 (뒤에서 재생돼 보이지 않으므로 닫힌 뒤에 보여 준다)
  if (app.ui.overlay) return {};
  const prev = seen[v.pid];
  seen[v.pid] = { life: v.me.life, gold: v.me.gold, round: v.round };
  if (!prev) return {};
  const lifeDelta = v.me.life - prev.life;
  const goldDelta = v.me.gold - prev.gold;
  return {
    life: lifeDelta < 0 ? 'fx-down' : lifeDelta > 0 ? 'fx-up' : '',
    gold: goldDelta < 0 ? 'fx-down' : goldDelta > 0 ? 'fx-up' : '',
    lifeDelta, goldDelta,
  };
}

function opponentRow(app, v) {
  const lr = v.opponent.lastResolved;
  return h('div', { class: 'opp-row', 'aria-label': '상대의 직전 결산 필드' },
    h('div', { class: 'row-label' }, h('b', null, '상대 직전 필드'), h('small', null, lr ? `R${lr.round} 결산 기준` : '아직 공개된 필드 없음')),
    h('div', { class: 'slots' },
      MARKETS.map((m, i) => {
        const u = lr?.field[i];
        return u ? companyCard(app.catalog, u, { size: 'xs', title: '눌러서 자세히 보기', onClick: () => { app.ui.zoom = u.cid; app.render(); } }) : emptySlot(m, { size: 'xs' });
      })));
}

/** 국면 효과 요약: 카탈로그 규칙(regimeSectorMods·pricePerRegime)에서 만든다 — 수치 하드코딩 금지 */
function regimeEffects(catalog, regime) {
  const r = catalog.rules;
  const mods = r.regimeSectorMods[String(regime)];
  const parts = Object.entries(mods).filter(([, d]) => d !== 0).sort((a, b) => b[1] - a[1])
    .map(([sec, d]) => `${catalog.sectors[sec].short ?? catalog.sectors[sec].name} ${signed(d)}`);
  if (regime !== 0) parts.push(`물가 피해 ${signed(r.pricePerRegime * regime)}`);
  return parts.length ? parts.join(' · ') : '보정 없음';
}

function gauge(app, v) {
  const me = v.me;
  const r = app.catalog.rules;
  const cap = r.totalPressureCap;
  const opp = r.playerPressureCap;
  const regimeOf = (x) => (x <= r.tightMax ? -1 : x >= r.easingMin ? 1 : 0);
  const B = me.roundFx.baseZero ? 0 : v.base.current;
  const known = B + v.myPressure + me.roundFx.tempPressure;
  const lo = Math.max(-cap, known - opp);
  const hi = Math.min(cap, known + opp);
  const knownClip = Math.max(-cap, Math.min(cap, known));
  // 축은 -cap-0.5 ~ cap+0.5: 끝 눈금 숫자가 잘리지 않고, 국면 경계가 정수 사이(예: -1.5)에 온다
  const span = 2 * cap + 1;
  const pos = (x) => `${((x + cap + 0.5) / span) * 100}%`;
  const width = (a, b) => `${((b - a) / span) * 100}%`;
  const possible = new Set([regimeOf(lo), regimeOf(knownClip), regimeOf(hi)]);
  if (possible.has(-1) && possible.has(1)) possible.add(0);
  const zones = [
    [-1, 'tight', -cap - 0.5, r.tightMax + 0.5, `${signed(-cap)} ~ ${signed(r.tightMax)}`],
    [0, 'balanced', r.tightMax + 0.5, r.easingMin - 0.5, `${signed(r.tightMax + 1)} ~ ${signed(r.easingMin - 1)}`],
    [1, 'easing', r.easingMin - 0.5, cap + 0.5, `${signed(r.easingMin)} ~ ${signed(cap)}`],
  ];
  const ticks = [];
  for (let i = -cap; i <= cap; i++) {
    ticks.push(h('span', { class: `tick ${i === 0 ? 'zero' : ''}`, style: { left: pos(i) } }),
      h('span', { class: `tick-num ${i === knownClip ? 'now' : ''}`, style: { left: pos(i) }, 'aria-hidden': 'true' }, signed(i)));
  }
  const names = [-1, 0, 1].filter((x) => possible.has(x)).map(regimeName);
  const outlook = names.length === 1 ? `이번 결산 국면: ${names[0]} (확정)` : `이번 결산 국면: ${names.join(' 또는 ')} (상대 압력에 따라)`;
  return h('div', { class: 'gauge', role: 'group', 'aria-label': '경제 국면' },
    h('div', { class: 'gauge-body' },
      h('div', { class: 'gauge-zones' },
        zones.map(([reg, cls, a, b, range]) => h('div', {
          class: `zone ${cls} ${possible.has(reg) ? 'possible' : 'impossible'}`, style: { left: pos(a), width: width(a, b) },
          title: `${regimeName(reg)} (압력 합계 ${range}): ${regimeEffects(app.catalog, reg)}${possible.has(reg) ? '' : ' — 이번 라운드에는 나올 수 없음'}`,
        },
        h('span', { class: 'zone-name' }, regimeName(reg), h('small', null, range)),
        h('span', { class: 'zone-fx' }, regimeEffects(app.catalog, reg))))),
      h('div', { class: 'gauge-axis' },
        h('span', { class: 'axis-line' }),
        h('span', { class: 'unknown-band', style: { left: pos(lo), width: width(lo, hi) }, title: `상대의 지속 압력(${signed(-opp)}~${signed(opp)})에 따라 이 범위 안에서 정해집니다` }),
        ticks,
        h('span', { class: 'marker', style: { left: pos(knownClip) }, title: `내가 아는 압력 합계 ${signed(known)}` }))),
    h('div', { class: 'gauge-legend' },
      h('span', { class: 'outlook' }, h('b', null, outlook)),
      h('span', null, '압력 합계 = 기본 ', h('b', null, signed(B)), me.roundFx.baseZero ? ' (브레턴우즈)' : '',
        ' + 내 지속 ', h('b', null, signed(v.myPressure)),
        me.roundFx.tempPressure ? [' + 이번 주문 ', h('b', null, signed(me.roundFx.tempPressure))] : null,
        ' + 상대 ', h('b', null, `${signed(-opp)}~${signed(opp)}`), h('small', null, ' (비공개)')),
      h('span', { class: 'muted' }, `다음 라운드 기본 압력 ${signed(v.base.next)}`),
      h('span', { class: 'gauge-key muted' }, h('i', { class: 'key-marker', 'aria-hidden': 'true' }), ' 내가 아는 값 ', h('i', { class: 'key-band', 'aria-hidden': 'true' }), ' 가능한 범위')));
}

/** 구매·합성 직후 한 번만 붙는 등장 연출 클래스 */
function freshCls(app, u) {
  if (u.uid !== app.ui.fresh) return '';
  return app.ui.freshKind === 'merge' ? 'fresh fresh-merge' : 'fresh';
}

function slotClick(app, v, zone, idx) {
  return () => {
    const me = v.me;
    const arr = zone === 'field' ? me.field : me.bench;
    if (app.ui.targeting !== null) {
      if (zone === 'field' && arr[idx]) app.act({ type: 'useOrder', slot: app.ui.targeting, target: idx });
      else app.flash('주문 대상은 내 필드 기업이어야 합니다.');
      app.ui.targeting = null;
      app.render();
      return;
    }
    const sel = app.ui.selected;
    if (sel) {
      app.ui.selected = null;
      if (sel.zone === zone && sel.idx === idx) { app.render(); return; }
      app.act({ type: 'move', from: sel, to: { zone, idx } });
      return;
    }
    if (arr[idx]) { app.ui.selected = { zone, idx }; app.render(); }
  };
}

function fieldRow(app, v) {
  const sel = app.ui.selected;
  return h('div', { class: 'field-row' },
    h('div', { class: 'row-label' }, h('b', null, '내 필드'), h('small', null, '인접은 바로 옆 칸만')),
    h('div', { class: 'slots' },
      MARKETS.map((m, i) => {
        const u = v.me.field[i];
        const isSel = sel?.zone === 'field' && sel.idx === i;
        const onClick = slotClick(app, v, 'field', i);
        return h('div', { class: 'market' },
          u ? companyCard(app.catalog, u, { onClick, selected: isSel, extraClass: [app.ui.targeting !== null ? 'targetable' : '', freshCls(app, u)].join(' ').trim() })
            : emptySlot(m, { onClick, hint: sel ? '여기로 이동' : '빈 칸' }),
          h('span', { class: 'market-label' }, m));
      })));
}

function benchRow(app, v) {
  const sel = app.ui.selected;
  return h('div', { class: 'bench-row' },
    h('div', { class: 'row-label' }, h('b', null, '예비'), h('small', null, '효과 미발동')),
    h('div', { class: 'slots' },
      v.me.bench.map((u, i) => {
        const onClick = slotClick(app, v, 'bench', i);
        const isSel = sel?.zone === 'bench' && sel.idx === i;
        return u ? companyCard(app.catalog, u, { size: 'sm', onClick, selected: isSel, extraClass: freshCls(app, u) }) : emptySlot(`예비 ${i + 1}`, { size: 'sm', onClick, hint: sel ? '여기로 이동' : '' });
      })));
}

function shopRow(app, v) {
  const me = v.me;
  const s = app.session;
  const invest = v.phase === 'invest' && !me.done;
  const refreshWhy = s.why({ type: 'refresh' });
  return h('div', { class: 'shop-row' },
    h('div', { class: 'row-label' },
      h('b', null, '인수 시장'),
      h('small', null, me.frozen ? '동결됨: 다음 라운드에 그대로 유지' : me.counters.refillUsed ? '자동 보충 사용함' : '첫 구매 후 빈 칸 1장 무료 보충')),
    h('div', { class: `slots shop ${me.frozen ? 'frozen' : ''} ${app.ui.shopFx ? 'shop-fx' : ''}` },
      me.shop.map((cid, i) => {
        if (!cid) return emptySlot('빈 칸', { size: 'sm' });
        const why = s.why({ type: 'buy', slot: i });
        // FR-41: 발전한 라운드에는 첫 칸(새 시대 보장 칸)을 강조
        const g = app.ui.guaranteed;
        const guaranteed = i === 0 && !!g && g.round === v.round && g.cid === cid;
        const tip = guaranteed ? '새 시대 보장 칸 · ' : '';
        return h('div', { class: 'shop-slot' }, companyCard(app.catalog, cid, {
          size: 'sm', price: v.costs?.buy[i] ?? null, disabled: !invest, extraClass: [why ? 'unaffordable' : '', guaranteed ? 'guaranteed' : ''].join(' ').trim(),
          title: tip + (why ? `인수 불가: ${why}` : `인수 ${v.costs?.buy[i]}G`), onClick: () => app.act({ type: 'buy', slot: i }),
        }), h('button', { class: 'info-btn', title: '인수 전에 황금 효과와 경제 이야기 보기', 'aria-label': '자세히', onClick: () => { app.ui.zoom = cid; app.render(); } }, '자세히'));
      })),
    h('div', { class: 'shop-actions' },
      h('button', { class: 'btn', disabled: !!refreshWhy || null, title: refreshWhy ?? (v.costs?.refreshGuarantee ? '첫 칸에 최고 시대 기업 보장' : null), onClick: () => app.act({ type: 'refresh' }) },
        v.costs?.refresh === 0 ? '무료 갱신' : `갱신 ${v.costs?.refresh ?? 1}G`, me.freeRefresh ? ` (무료권 ${me.freeRefresh})` : ''),
      h('button', { class: 'btn', 'aria-pressed': me.frozen ? 'true' : 'false', disabled: !invest || null, onClick: () => app.act({ type: 'freeze' }) }, me.frozen ? '동결 해제' : '동결')));
}

function selectionBar(app, v) {
  const sel = app.ui.selected;
  if (!sel) return h('div', { class: 'selection-bar empty' });
  const u = (sel.zone === 'field' ? v.me.field : v.me.bench)[sel.idx];
  if (!u) return h('div', { class: 'selection-bar empty' });
  const c = app.catalog.companies.find((x) => x.id === u.cid);
  const mergeWhy = app.session.why({ type: 'merge', cid: u.cid });
  const sellWhy = app.session.why({ type: 'sell', zone: sel.zone, idx: sel.idx });
  return h('div', { class: 'selection-bar' },
    h('span', null, h('b', null, `${u.golden ? '황금 ' : ''}${c.name}`), ` 선택됨`),
    h('button', { class: 'btn small', disabled: !!sellWhy || null, title: sellWhy, onClick: () => { app.ui.selected = null; app.act({ type: 'sell', zone: sel.zone, idx: sel.idx }); } }, '판매 +1G'),
    h('button', { class: `btn small ${mergeWhy ? '' : 'primary'}`, disabled: !!mergeWhy || null, title: mergeWhy, onClick: () => { app.ui.selected = null; app.act({ type: 'merge', cid: u.cid }); } }, '같은 기업 3장 합성'),
    h('button', { class: 'btn small ghost', onClick: () => { app.ui.zoom = u.cid; app.render(); } }, '자세히'),
    h('button', { class: 'btn small ghost', onClick: () => { app.ui.selected = null; app.render(); } }, '선택 취소'));
}

function advanceButton(app, v) {
  const me = v.me;
  const r = app.catalog.rules;
  if (me.era >= 4) return h('div', { class: 'advance done' }, h('b', null, '최종 시대'), h('small', null, '디지털 자본의 시대에 도달했습니다'));
  const why = app.session.why({ type: 'advance' });
  const cost = v.costs?.advance;
  const base = r.advanceBaseCost[me.era - 1];
  const next = app.catalog.eras[me.era];
  const strong = !why && v.round >= r.advanceRecommendRound[me.era - 1];
  const weak = !why && !strong && v.round >= r.advanceHintRound[me.era - 1];
  const ch = app.catalog.characters.find((c) => c.id === me.character);
  return h('button', { class: `advance ${strong ? 'glow-strong' : weak ? 'glow-weak' : ''}`, disabled: !!why || null, title: why, onClick: () => app.act({ type: 'advance' }) },
    h('b', null, `시대 발전 ${cost ?? base}G`),
    h('small', null, cost !== null && cost < base ? `기본 ${base}G, 체류 할인 -${base - cost}G` : `기본 ${base}G`),
    h('small', null, `ERA ${ROMAN[me.era]} ${next.name}: 기업 6종 해금, 상점 ${r.slotsByEra[me.era]}칸`),
    ch ? h('small', null, `능력 진화: ${ch.effects[me.era]}`) : null,
    strong ? h('em', null, '지금 발전하기 좋은 시점입니다') : null);
}

function characterPanel(app, v) {
  const me = v.me;
  const ch = app.catalog.characters.find((c) => c.id === me.character);
  if (!ch) return null;
  const text = ch.effects[me.era - 1];
  let control = null;
  if (me.character === 'central_bank') {
    control = h('div', { class: 'segmented', role: 'group', 'aria-label': '압력 방향' },
      [[-1, '긴축'], [0, '중립'], [1, '완화']].map(([dir, label]) => h('button', {
        class: `btn small ${me.cbDirection === dir ? 'primary' : ''}`, 'aria-pressed': me.cbDirection === dir ? 'true' : 'false',
        disabled: (me.cbDirection !== dir && !!app.session.why({ type: 'setDirection', dir })) || null,
        onClick: () => app.act({ type: 'setDirection', dir }),
      }, label)));
  } else if (me.character === 'mint' || me.character === 'short_fund') {
    const why = app.session.why({ type: 'useAbility' });
    control = h('button', { class: 'btn small', disabled: !!why || null, title: why, onClick: () => app.act({ type: 'useAbility' }) }, me.eraAbilityUsed ? '이번 시대에 사용함' : '능력 사용');
  } else if (me.character === 'credit_rater') {
    control = h('small', { class: 'muted' }, me.eraAbilityUsed ? '이번 시대에 사용함' : '양측 투자 종료 후 검토 단계에서 사용');
  }
  return h('div', { class: 'panel-block character-panel' },
    portrait(app, ch.id, me.era, 'sm'),
    h('div', null, h('h4', null, `${ch.name}`, h('small', null, ch.role)), h('p', null, text), control));
}

function sidePanel(app, v) {
  const me = v.me;
  const rules = app.catalog.rules;
  const endWhy = app.session.why({ type: 'endInvest' });
  return h('aside', { class: 'side' },
    advanceButton(app, v),
    characterPanel(app, v),
    h('div', { class: 'panel-block' },
      h('h4', null, `주문 ${me.orders.length}/${rules.orderMax}`, h('small', null, me.counters.orderUsed ? '이번 라운드 사용함' : '라운드당 1장 무료')),
      me.orders.length ? h('ul', { class: 'items' }, me.orders.map((id, slot) => {
        const o = app.catalog.orders.find((x) => x.id === id);
        const why = app.session.why({ type: 'useOrder', slot, target: o.target === 'field' ? me.field.findIndex(Boolean) : undefined });
        const blocked = why && !(o.target === 'field' && me.field.some(Boolean) && why.includes('지정'));
        return h('li', null, art(app.catalog.assets, 'rewards', id, { cls: 'item-art', glyph: '✦' }), h('b', null, o.name), h('span', null, o.effect),
          h('button', { class: 'btn small', disabled: blocked || null, title: blocked ? why : null,
            onClick: () => { if (o.target === 'field') { app.ui.targeting = slot; app.ui.selected = null; app.render(); } else app.act({ type: 'useOrder', slot }); } },
          o.target === 'field' ? '대상 고르기' : '사용'));
      })) : h('p', { class: 'muted' }, '같은 기업 3장을 합성하면 보상으로 얻습니다.'),
      app.ui.targeting !== null ? h('button', { class: 'btn small ghost', onClick: () => { app.ui.targeting = null; app.render(); } }, '주문 취소') : null),
    h('div', { class: 'panel-block' },
      h('h4', null, `영구 강화 ${me.perks.length}/${rules.perkMax}`),
      me.perks.length ? h('ul', { class: 'items' }, me.perks.map((id) => {
        const p = app.catalog.perks.find((x) => x.id === id);
        return h('li', null, art(app.catalog.assets, 'rewards', id, { cls: 'item-art', glyph: '◎' }), h('b', null, p.name), h('span', null, p.effect));
      })) : h('p', { class: 'muted' }, '아직 없음')),
    h('div', { class: 'panel-block risk' },
      h('h4', null, '위험 투자', h('small', null, `이번 라운드 ${me.counters.riskGold}/${rules.riskMax}G`)),
      h('div', { class: 'row' }, [1, 2, 3].map((n) => {
        const why = app.session.why({ type: 'risk', amount: n });
        const cost = v.costs?.risk[n - 1];
        return cost === null || cost === undefined ? null : h('button', { class: 'btn small', disabled: !!why || null, title: why, onClick: () => app.act({ type: 'risk', amount: n }) }, `+${n}G`, h('small', null, ` 생존 -${cost}`));
      }))),
    h('button', { class: 'btn primary big end-invest', disabled: !!endWhy || null, title: endWhy, onClick: () => { app.ui.selected = null; app.ui.targeting = null; app.act({ type: 'endInvest' }); } },
      me.done ? '상대를 기다리는 중' : '투자 종료'));
}

function reviewPanel(app, v) {
  const me = v.me;
  const n = app.catalog.characters.find((c) => c.id === 'credit_rater').eraValues[me.era - 1].markets;
  const peeked = v.review.peeked;
  const pick = app.ui.reviewPick;
  return h('aside', { class: 'side review' },
    h('h3', null, '신용평가 검토'),
    peeked
      ? [h('p', null, '상대가 확정한 시장입니다. 내 필드 안에서만 위치를 바꿀 수 있습니다.'),
        h('ul', { class: 'items' }, peeked.field.map((x) => h('li', null, h('b', null, MARKETS[x.idx]),
          x.unit ? `${x.unit.golden ? '황금 ' : ''}${app.catalog.companies.find((c) => c.id === x.unit.cid).name} (기본+성장 ${app.catalog.companies.find((c) => c.id === x.unit.cid).power * (x.unit.golden ? 2 : 1) + x.unit.growth})` : '비어 있음')))]
      : [h('p', null, n >= 5 ? '상대가 확정한 필드 전체를 확인할 수 있습니다.' : `확인할 상대 시장 ${n}곳을 고르세요.`),
        n < 5 ? h('div', { class: 'row wrap' }, MARKETS.map((m, i) => h('button', {
          class: `btn small ${pick.includes(i) ? 'primary' : ''}`, 'aria-pressed': pick.includes(i) ? 'true' : 'false',
          onClick: () => { app.ui.reviewPick = pick.includes(i) ? pick.filter((x) => x !== i) : [...pick, i].slice(-n); app.render(); },
        }, m))) : null,
        h('button', { class: 'btn primary', disabled: (n < 5 && pick.length !== n) || null, onClick: () => { app.act({ type: 'reviewPeek', markets: n < 5 ? pick : [0, 1, 2, 3, 4] }); app.ui.reviewPick = []; } }, '확인하기')],
    h('button', { class: 'btn big', onClick: () => { app.ui.selected = null; app.act({ type: 'reviewDone' }); } }, peeked ? '검토 완료' : '사용하지 않고 진행'));
}

function zoomOverlay(app) {
  return h('div', { class: 'modal-backdrop', onClick: (e) => { if (e.target === e.currentTarget) { app.ui.zoom = null; app.render(); } } },
    h('div', { class: 'modal', role: 'dialog', 'aria-label': '카드 자세히' },
      zoomPanel(app.catalog, app.ui.zoom),
      h('button', { class: 'btn', onClick: () => { app.ui.zoom = null; app.render(); } }, '닫기')));
}

/** 시대 배경 그림을 CSS 변수용 url()로. 없으면 none (단색 배경으로 대체) */
export function eraArt(app, era) {
  const url = app.catalog.assets?.art?.eras?.[String(era)];
  return url ? `url("${url.replace(/"/g, '%22')}")` : 'none';
}
