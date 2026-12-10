// FR-39: 체험형 튜토리얼 5개. 실제 규칙 엔진을 사용하고, 목표 달성을 위해 기업·자금·주문만 미리 배정한다.
// 배정한 카드는 공유 재고에서 빼서 재고 보존(FR-08)을 유지한다.

function take(state, cid) {
  if (state.pool[cid] <= 0) throw new Error(`튜토리얼 재고 부족: ${cid}`);
  state.pool[cid] -= 1;
}

function setupGame(engine, character, seed) {
  let s = engine.createGame({ seed, mode: 'tutorial', candidates: [[character], ['insurer']] });
  s = engine.apply(s, { type: 'selectCharacter', pid: 0, characterId: character }).state;
  s = engine.apply(s, { type: 'selectCharacter', pid: 1, characterId: 'insurer' }).state;
  return structuredClone(s);
}

function assign(state, pid, { gold, life, era, shop, field, bench, orders, perks }) {
  const p = state.players[pid];
  if (gold !== undefined) p.gold = gold;
  if (life !== undefined) p.life = life;
  if (era !== undefined) { p.era = era; p.eraEnteredRound = state.round; }
  if (shop) {
    for (const cid of p.shop) if (cid) state.pool[cid] += 1;
    shop.forEach((cid) => cid && take(state, cid));
    p.shop = shop.slice();
  }
  const units = (list) => list.map((x) => {
    if (!x) return null;
    const [cid, growth = 0] = Array.isArray(x) ? x : [x];
    take(state, cid);
    return { uid: state.nextUid++, cid, golden: false, growth };
  });
  // 필드 5칸·예비 3칸 길이를 반드시 유지한다 (짧은 배열이면 빈 칸이 사라져 구매 배치가 틀어짐)
  const pad = (list, n) => [...list, ...Array(Math.max(0, n - list.length)).fill(null)].slice(0, n);
  if (field) p.field = pad(units(field), p.field.length);
  if (bench) p.bench = pad(units(bench), p.bench.length);
  if (orders) p.orders = orders.slice();
  if (perks) p.perks = perks.slice();
}

const has = (list, cid, pred = () => true) => list.some((u) => u && u.cid === cid && pred(u));

export const TUTORIALS = [
  {
    title: '첫 인수',
    steps: [
      '상점에서 제철소와 철도회사를 인수하세요. 첫 구매 뒤에는 빈 칸이 무료로 보충됩니다.',
      '제철소는 오른쪽 산업 기업을 +2 지원합니다. 필드 카드를 눌러 제철소 바로 오른쪽에 철도회사를 두세요.',
    ],
    setup(engine) {
      const s = setupGame(engine, 'venture', 'tutorial-1');
      assign(s, 0, { gold: 7, shop: ['steel', 'coal', 'rail'] });
      return s;
    },
    step(v) { return has(v.me.field, 'steel') && has(v.me.field, 'rail') ? 1 : 0; },
    done(v) { return v.me.field.some((u, i) => u?.cid === 'steel' && v.me.field[i + 1]?.cid === 'rail'); },
  },
  {
    title: '산업혁명',
    steps: [
      '제철소를 하나 더 인수해 같은 기업 3장을 모으세요.',
      '제철소 카드를 누르고 "같은 기업 3장 합성"을 누르세요. 황금 기업은 기본 경쟁력과 능력이 2배입니다.',
      '합성하면 특별 보상이 나타납니다. 하나를 고르세요.',
      '보상을 포기했습니다. 이 시나리오는 보상 선택이 목표입니다. 건너뛰기로 넘어가거나 타이틀에서 다시 시작하세요.',
    ],
    setup(engine) {
      const s = setupGame(engine, 'private_equity', 'tutorial-2');
      assign(s, 0, { gold: 3, field: ['steel', 'steel'], shop: ['steel', 'coal', 'gold'] });
      return s;
    },
    step(v) {
      const n = [...v.me.field, ...v.me.bench].filter((u) => u?.cid === 'steel' && !u.golden).length;
      if (v.me.pendingReward) return 2;
      if (v.me.stats.merges > 0 && v.me.perks.length + v.me.orders.length === 0) return 3;
      return n >= 3 ? 1 : 0;
    },
    // 명세: 보상 1개 선택 → 포기하면 완료가 아니다
    done(v) { return has(v.me.field, 'steel', (u) => u.golden) && !v.me.pendingReward && v.me.stats.merges > 0 && v.me.perks.length + v.me.orders.length > 0; },
  },
  {
    title: '통화정책',
    steps: [
      '국면 게이지를 보세요. 아래 숫자 축의 마름모는 내가 아는 압력 합계, 빗금은 상대 압력까지 더했을 때 가능한 범위입니다. 흐리게 보이는 국면은 이번 라운드에 나올 수 없습니다.',
      '개발금융기관(완화 압력 +1)을 인수하고, 금 태환 주문(이번 라운드 압력 -2)을 사용해 마름모가 어떻게 움직이는지 비교하세요.',
    ],
    setup(engine) {
      const s = setupGame(engine, 'central_bank', 'tutorial-3');
      assign(s, 0, { gold: 6, era: 2, shop: ['development', 'insurance', 'oil', 'auto'], orders: ['convert'] });
      return s;
    },
    step(v) { return has(v.me.field, 'development') || v.me.counters.orderUsed ? 1 : 0; },
    done(v) { return has(v.me.field, 'development') && v.me.roundFx.tempPressure !== 0; },
  },
  {
    title: '경제 위기',
    steps: [
      '8라운드, 물가가 높아지는 시기입니다. 물가 피해는 방어해도 최소 1입니다.',
      '자금이 부족합니다. 위험 투자로 생존 자산을 자금으로 바꾸고(1G 2, 2G 3, 3G 5), 곡물 비축소나 금광으로 물가 피해를 막으세요.',
      '투자 종료를 눌러 결산에서 물가 피해가 얼마나 줄었는지 확인하세요.',
    ],
    setup(engine) {
      const s = setupGame(engine, 'commodity_trader', 'tutorial-4');
      s.round = 8;
      assign(s, 0, { gold: 1, life: 24, era: 2, shop: ['grain', 'gold', 'coal', 'oil'], field: ['steel', 'rail'] });
      return s;
    },
    // f: 튜토리얼 진행 기록 (main.js가 위험 투자 성공 시 risked = true)
    step(v, f) { return f.risked && (has(v.me.field, 'grain') || has(v.me.field, 'gold')) ? 2 : f.risked ? 1 : 0; },
    // 명세: 물가 피해 방어 확인 → 방어 기업을 두고 결산(8R)까지 본다
    done(v, f) { return f.risked && v.round >= 9 && (has(v.me.field, 'grain') || has(v.me.field, 'gold')); },
  },
  {
    title: '디지털 혁명',
    steps: [
      '반도체 기업은 양옆 기업을, AI 기업은 인접 기업의 영구 성장을 이용합니다. 에너지 그리드는 다른 디지털 기업이 많을수록 강해집니다.',
      '세 기업을 모두 필드에 배치하고 투자 종료를 눌러 결산을 확인하세요.',
    ],
    setup(engine) {
      const s = setupGame(engine, 'venture', 'tutorial-5');
      assign(s, 0, { gold: 12, era: 4, shop: ['chip', 'ai', 'grid', 'stable', 'crypto', 'mining'], field: [['auto', 4], null, null, ['steel', 2], null] });
      return s;
    },
    step(v) { return ['chip', 'ai', 'grid'].every((c) => has(v.me.field, c)) ? 1 : 0; },
    done(v) { return v.round >= 2 && ['chip', 'ai', 'grid'].every((c) => has(v.me.field, c)); },
  },
];
