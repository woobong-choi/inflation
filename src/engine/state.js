// FR-01, FR-02, FR-05, FR-06, FR-13, FR-25: 게임 생성과 라운드 시작.

import { makeStream, randInt, shuffle } from './rng.js';
import { rollShop } from './shop.js';

const STREAMS = ['shop', 'reward', 'effect', 'character'];

export function baseGold(ctx, round) {
  return Math.min(ctx.rules.baseGoldMax, ctx.rules.baseGoldStart + round);
}

export function freshCounters() {
  return {
    purchases: 0, // 자동 보충 제외
    sales: 0,
    refreshes: 0, // 일반 갱신 횟수 (발전 무료 갱신 제외)
    merges: 0,
    refillUsed: false,
    orderUsed: false,
    riskGold: 0,
    advanced: false,
    industryDiscountUsed: false,
    ventureEra1Done: false,
    ventureDigitalDone: false,
    ventureOtherDone: false,
    riskcapitalGrowth: 0,
  };
}

export function freshRoundFx() {
  return {
    priceDef: 0, // 주문에 의한 이번 라운드 내 물가 방어
    tempPressure: 0, // 일시 압력 S
    sectorBonus: { industry: 0, finance: 0, commodity: 0 },
    strongestHits: [], // 내가 상대 최강 기업에 거는 고정 감소량
    halveStrongest: false, // 공매도 공격 주문
    commonPrice: 0, // 내가 일으킨 공통 물가 변동 (주문·조폐국). 결산에서 양측 합산
    baseZero: false, // 브레턴우즈 (결산에서 어느 쪽이든 사용 시 B=0)
  };
}

function newPlayer(ctx, state, id) {
  const r = ctx.rules;
  const cstream = state.rng.players[id].character;
  const all = shuffle(cstream, ctx.catalog.characters.map((c) => c.id));
  const forced = state.setup.candidates?.[id];
  return {
    id,
    character: null,
    candidates: forced ? forced.slice() : all.slice(0, r.candidateCount),
    life: r.startLife,
    gold: 0,
    nextGold: 0, // 결산에서 계산된 다음 라운드 이월+보너스
    era: 1,
    eraEnteredRound: 1,
    eraAbilityUsed: false,
    cbDirection: 0,
    field: Array(r.fieldSize).fill(null),
    bench: Array(r.benchSize).fill(null),
    shop: [],
    frozen: false,
    orders: [],
    perks: [],
    pendingReward: null,
    freeRefresh: 0,
    nextFreeRefresh: 0,
    refreshGuarantee: false,
    nextRefreshGuarantee: false,
    counters: freshCounters(),
    roundFx: freshRoundFx(),
    done: false,
    lastResolved: null,
    stats: { merges: 0, ordersUsed: 0, perksTaken: 0, priceDamage: 0, combatDamage: 0, advances: [] },
  };
}

export function createGame(ctx, opts = {}) {
  const seed = opts.seed ?? 'inflation';
  const state = {
    ruleset: ctx.catalog.ruleset,
    seed: String(seed),
    mode: opts.mode ?? 'ai',
    // 테스트·튜토리얼·밸런스 실험용 후보 고정. 기록 재생을 위해 상태에 보존한다.
    setup: { candidates: opts.candidates ?? null },
    round: 0,
    phase: 'select',
    rng: {
      macro: makeStream(seed, 'macro'),
      players: [0, 1].map((pid) => Object.fromEntries(STREAMS.map((k) => [k, makeStream(seed, `p${pid}:${k}`)]))),
    },
    pool: Object.fromEntries(ctx.catalog.companies.map((c) => [c.id, ctx.rules.copiesByEra[c.era - 1]])),
    base: { current: 0, next: 0 },
    nextUid: 1,
    firstActor: 0,
    players: [],
    snapshot: null,
    review: null,
    actions: [],
    history: [],
    result: null,
  };
  state.players = [newPlayer(ctx, state, 0), newPlayer(ctx, state, 1)];
  return state;
}

export function drawBase(ctx, state) {
  const deck = ctx.rules.baseDeck;
  return deck[randInt(state.rng.macro, deck.length)];
}

export function startRound(ctx, state, events) {
  state.round += 1;
  const r = state.round;
  if (r === 1) state.base.current = 0;
  else state.base.current = state.base.next;
  state.base.next = drawBase(ctx, state);
  state.firstActor = (r - 1) % 2;
  state.snapshot = null;
  state.review = null;
  state.phase = 'invest';

  for (const p of state.players) {
    p.gold = p.nextGold + baseGold(ctx, r);
    p.nextGold = 0;
    p.freeRefresh = p.nextFreeRefresh;
    p.nextFreeRefresh = 0;
    p.refreshGuarantee = p.nextRefreshGuarantee;
    p.nextRefreshGuarantee = false;
    p.counters = freshCounters();
    p.roundFx = freshRoundFx();
    p.done = false;
    p.pendingReward = null;
  }
  // 초기 상점 배정 순서는 라운드마다 교대 (공유 재고이므로 순서가 결과에 영향)
  for (const pid of [state.firstActor, 1 - state.firstActor]) {
    const p = state.players[pid];
    if (p.frozen) p.frozen = false; // 동결: 남은 카드와 빈 슬롯 유지
    else rollShop(ctx, state, p);
  }
  events.push({ type: 'roundStart', round: r, base: { ...state.base } });
}
