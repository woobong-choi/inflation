// 보상 발견(FR-21/22), 시대 전환 연출(FR-41), 결산 화면(FR-33), 경기 결과.
// 연출은 표시만 하며 상태를 바꾸지 않는다. 건너뛰어도 결과는 같다.

import { h, ROMAN, signed, regimeName, download } from './dom.js';
import { rewardCard, companyCard } from './cards.js';
import { eraArt } from './battle.js';

const MARKETS = ['I', 'II', 'III', 'IV', 'V'];

export function rewardModal(app, v) {
  const me = v.me;
  const cands = me.pendingReward.candidates;
  const pick = app.ui.rewardPick;
  const chosen = pick !== null ? cands[pick] : null;
  const full = chosen && (chosen.kind === 'order' ? me.orders.length >= app.catalog.rules.orderMax : me.perks.length >= app.catalog.rules.perkMax);
  const choose = (index) => {
    const c = cands[index];
    const isFull = c.kind === 'order' ? me.orders.length >= app.catalog.rules.orderMax : me.perks.length >= app.catalog.rules.perkMax;
    if (isFull) { app.ui.rewardPick = index; app.render(); return; }
    app.ui.rewardPick = null;
    app.act({ type: 'chooseReward', index });
  };
  return h('div', { class: 'modal-backdrop' },
    h('div', { class: 'modal reward-modal', role: 'dialog', 'aria-label': '특별 보상 선택' },
      h('h2', null, '황금 기업 완성'),
      h('p', null, '특별 보상 하나를 고르세요. 고르기 전에는 다른 투자를 할 수 없습니다.'),
      h('div', { class: 'reward-row' }, cands.map((c, i) => rewardCard(app.catalog, c, { onClick: () => choose(i), selected: pick === i }))),
      full ? h('div', { class: 'replace-box' },
        h('p', null, chosen.kind === 'order' ? '주문 보관함이 가득 찼습니다. 바꿀 주문을 고르세요.' : '강화 보관함이 가득 찼습니다. 바꿀 강화를 고르세요. 바꾼 강화의 지난 효과는 되돌리지 않습니다.'),
        h('div', { class: 'row wrap' }, (chosen.kind === 'order' ? me.orders : me.perks).map((id, r) => {
          const item = (chosen.kind === 'order' ? app.catalog.orders : app.catalog.perks).find((x) => x.id === id);
          return h('button', { class: 'btn small', onClick: () => { app.ui.rewardPick = null; app.act({ type: 'chooseReward', index: pick, replace: r }); } }, `${item.name} 버리기`);
        }))) : null,
      h('button', { class: 'btn ghost', onClick: () => { app.ui.rewardPick = null; app.act({ type: 'skipReward' }); } }, '보상 받지 않기')));
}

export function eraOverlay(app, item) {
  const era = app.catalog.eras[item.era - 1];
  const v = app.session.view();
  const ch = app.catalog.characters.find((c) => c.id === v.me.character);
  const unlocked = app.catalog.companies.filter((c) => c.era === item.era);
  return h('div', { class: 'modal-backdrop era-overlay', style: { '--era': era.color, '--era-art': eraArt(app, item.era) } },
    h('div', { class: 'era-reveal', role: 'dialog', 'aria-label': '새로운 시대' },
      h('p', { class: 'era-kicker' }, '새로운 시대의 개막'),
      h('h2', null, h('span', { class: 'era-roman' }, `ERA ${ROMAN[item.era - 1]}`), era.name),
      h('p', { class: 'era-years' }, era.years),
      h('p', { class: 'era-history' }, era.history),
      h('div', { class: 'era-unlocks' },
        h('h4', null, `새로 등장하는 기업 ${unlocked.length}종`),
        h('div', { class: 'mini-cards' }, unlocked.map((c) => companyCard(app.catalog, c.id, { size: 'xs' })))),
      h('div', { class: 'era-rewards' },
        h('h4', null, '새로 나올 수 있는 특별 보상'),
        h('ul', null,
          h('li', null, h('b', null, '주문 '), app.catalog.orders.filter((o) => o.era === item.era).map((o) => o.name).join(', ')),
          h('li', null, h('b', null, '영구 강화 '), app.catalog.perks.filter((o) => o.era === item.era).map((o) => o.name).join(', ')))),
      h('ul', { class: 'era-facts' },
        h('li', null, `인수 시장 ${app.catalog.rules.slotsByEra[item.era - 1]}칸, 첫 칸은 새 시대 기업`),
        h('li', null, `상점을 무료로 갱신했습니다`),
        ch ? h('li', null, `${ch.name} 능력 진화: ${ch.effects[item.era - 1]}`) : null),
      h('button', { class: 'btn primary big', autofocus: true, onClick: () => app.nextOverlay() }, '계속')));
}

// 시장 칸: 기업 이름 + 최종 경쟁력 + 산출 내역 (어느 기업이 싸웠는지 보이도록)
function marketCell(app, row, value) {
  const c = row ? app.catalog.companies.find((x) => x.id === row.cid) : null;
  const name = c ? `${row.base > c.power ? '황금 ' : ''}${c.name} ` : '';
  return h('td', { title: breakdown(row) }, name ? h('span', { class: 'mk-name' }, name) : null, h('b', null, value), h('small', null, breakdown(row)));
}

function breakdown(row) {
  if (!row) return '빈 시장';
  const parts = [`기본 ${row.base}`];
  if (row.growth) parts.push(`성장 ${signed(row.growth)}`);
  if (row.regime) parts.push(`국면 ${signed(row.regime)}`);
  if (row.support) parts.push(`지원 ${signed(row.support)}`);
  if (row.hedge) parts.push(`헤지 교란 ${signed(row.hedge)}`);
  if (row.strongest) parts.push(`최강 교란 ${signed(row.strongest)}`);
  return parts.join(', ');
}

const DEF_NAMES = {
  insurance: '보험사', safety: '사회적 안전망', insurer: '보험사 능력', gold: '금광', grain: '곡물 비축소', grid: '에너지 그리드',
  reserve: '전략 비축기지', gold_standard: '금본위제', stockpile: '전략적 비축', target: '물가안정목표제', scarcity: '디지털 희소자산',
  central_bank: '중앙은행 능력', commodity_trader: '원자재 상사 능력', order: '주문',
};

export function resolveOverlay(app, item) {
  const v = app.session.view();
  const lr = v.lastRound;
  if (!lr || lr.round !== item.round) return null;
  const me = v.pid;
  const opp = 1 - me;
  const mine = lr.players[me];
  const theirs = lr.players[opp];
  const skip = app.settings.get('reduceMotion') || app.ui.skipReveal;
  const oppCombatDef = theirs.combatDefTotal ?? 0;
  return h('div', { class: 'modal-backdrop' },
    h('div', { class: `modal resolve ${skip ? 'no-anim' : ''}`, role: 'dialog', 'aria-label': `${lr.round}라운드 결산` },
      h('h2', null, `${lr.round}라운드 결산`),
      h('p', { class: 'eco-line' },
        `최종 압력 ${signed(lr.eco.P)} (기본 ${signed(lr.eco.B)}) → `, h('b', null, regimeName(lr.eco.regime)),
        `, 공통 물가 `, h('b', null, lr.eco.I)),
      h('table', { class: 'markets' },
        h('thead', null, h('tr', null, h('th', null, '시장'), h('th', null, '나'), h('th', null, ''), h('th', null, '상대'))),
        h('tbody', null, lr.markets.map((m, i) => {
          const my = me === 0 ? m.a : m.b;
          const th = me === 0 ? m.b : m.a;
          const res = m.winner === null ? '무' : m.winner === me ? '승' : '패';
          return h('tr', { class: `reveal res-${res}`, style: { '--i': i } },
            h('th', null, MARKETS[i]),
            marketCell(app, lr.powers[me][i], my),
            h('td', { class: 'verdict' }, res),
            marketCell(app, lr.powers[opp][i], th));
        }))),
      h('div', { class: 'damage reveal', style: { '--i': 5 } },
        h('div', null,
          h('h4', null, '나'),
          h('p', null, `전투 피해 ${mine.combatDamage}`, h('small', null, ` (승수 차 피해 ${mine.raw}, 방어 ${mine.combatDef.reduce((n, x) => n + x.v, 0)})`)),
          h('p', null, `물가 피해 ${mine.priceDamage}`, h('small', null, ` (공통 물가 ${lr.eco.I}, 방어 ${mine.priceDef.reduce((n, x) => n + x.v, 0)}${mine.priceDef.length ? `: ${mine.priceDef.map((d) => `${DEF_NAMES[d.src] ?? d.src} ${d.v}`).join(', ')}` : ''}${mine.priceDamage === 1 && lr.eco.I > 1 ? ', 최소 1' : ''})`)),
          h('p', { class: 'life-change' }, `생존 ${mine.lifeBefore} → `, h('b', null, mine.lifeAfter))),
        h('div', null,
          h('h4', null, '상대'),
          h('p', null, `전투 피해 ${theirs.combatDamage}`, h('small', null, ` (승수 차 피해 ${theirs.raw}, 방어 ${oppCombatDef})`)),
          h('p', null, `물가 피해 ${theirs.priceDamage}`, h('small', null, ` (방어 ${theirs.priceDefTotal ?? 0})`)),
          h('p', { class: 'life-change' }, `생존 ${theirs.lifeBefore} → `, h('b', null, theirs.lifeAfter)))),
      mine.growth?.length ? h('p', { class: 'growth-line reveal', style: { '--i': 6 } }, `영구 성장: ${mine.growth.map((g) => `${app.catalog.companies.find((c) => c.id === g.src)?.name ?? g.src} 효과 ${signed(g.v)}`).join(', ')}`) : null,
      h('div', { class: 'row' },
        skip ? null : h('button', { class: 'btn ghost', onClick: () => { app.ui.skipReveal = true; app.render(); } }, '연출 건너뛰기'),
        h('button', { class: 'btn primary big', autofocus: true, onClick: () => app.nextOverlay() }, lr.result ? '결과 보기' : '다음 라운드'))));
}

const REASONS = {
  bankrupt: '상대의 생존 자산이 바닥났습니다',
  double_bankrupt: '양측 모두 생존 자산이 바닥났고, 피해 직후 값이 더 높은 쪽이 이겼습니다',
  double_bankrupt_draw: '양측 모두 같은 값으로 생존 자산이 바닥났습니다',
  round_limit: '40라운드 안전 한도에 도달해 생존 자산을 비교했습니다',
  round_limit_draw: '40라운드 안전 한도에서 생존 자산이 같았습니다',
};

export function renderResult(app) {
  const s = app.session;
  const v = s.view();
  const r = v.result;
  const local = s.mode === 'local';
  let headline;
  if (r.winner === null) headline = '무승부';
  else if (local) headline = `플레이어 ${r.winner + 1} 승리`;
  else headline = r.winner === v.pid ? '시장의 최후 생존자' : '시장에서 밀려났습니다';
  const last = s.state.history.at(-1);
  const stats = s.state.players.map((p) => p.stats);
  const chars = s.state.players.map((p) => app.catalog.characters.find((c) => c.id === p.character)?.name);
  return h('main', { class: 'screen result-screen' },
    h('h1', { class: `result-head ${r.winner === v.pid || local ? 'win' : r.winner === null ? 'draw' : 'lose'}` }, headline),
    h('p', { class: 'muted' }, `${r.round}라운드 · ${REASONS[r.reason] ?? ''}`),
    h('table', { class: 'result-table' },
      h('thead', null, h('tr', null, h('th', null, ''), [0, 1].map((pid) => h('th', null, local ? `플레이어 ${pid + 1}` : pid === v.pid ? '나' : '상대', h('small', null, ` ${chars[pid]}`))))),
      h('tbody', null,
        row('최종 생존', [0, 1].map((pid) => Math.max(0, last.players[pid].lifeAfterRaw))),
        row('도달 시대', s.state.players.map((p) => `ERA ${ROMAN[p.era - 1]}`)),
        row('물가 피해 누계', stats.map((x) => x.priceDamage)),
        row('전투 피해 누계', stats.map((x) => x.combatDamage)),
        row('합성', stats.map((x) => `${x.merges}회`)),
        row('주문 사용', stats.map((x) => `${x.ordersUsed}회`)),
        row('강화 획득', stats.map((x) => `${x.perksTaken}종`)),
        row('시대 발전', stats.map((x) => x.advances.map((a) => `R${a.round}`).join(', ') || '없음')))),
    h('nav', { class: 'row' },
      h('button', { class: 'btn primary big', onClick: () => app.startGame(s.mode) }, '다시 시작'),
      h('button', { class: 'btn big', onClick: () => app.toTitle() }, '타이틀로'),
      h('button', { class: 'btn ghost', onClick: () => download(`inflation-${s.state.seed}.json`, JSON.stringify(app.engine.exportRecord(s.state), null, 2)) }, '경기 기록 저장')));
}

function row(label, vals) {
  return h('tr', null, h('th', null, label), vals.map((x) => h('td', null, x)));
}
