// FR-36: 휴리스틱 AI. 입력은 플레이어 뷰(view)와 엔진이 계산한 합법 행동 목록(legal)뿐이다.
// 상대 비공개 상태·재고·RNG·시드에 접근하지 않는다. 결정은 결정론적이다.

const MAX_ACTIONS_PER_ROUND = 80;

export function createBot(catalog, options = {}) {
  const comp = Object.fromEntries(catalog.companies.map((c) => [c.id, c]));
  const rules = catalog.rules;
  const policy = options.policy ?? 'balanced';
  const memo = { round: -1, count: 0, sells: 0, refreshes: 0, risked: false, peeked: false };

  const unitValue = (u) => (u ? comp[u.cid].power * (u.golden ? 2 : 1) + u.growth : -1);

  function scoreShopCard(view, cid) {
    const c = comp[cid];
    const owned = [...view.me.field, ...view.me.bench].filter((u) => u && u.cid === cid && !u.golden).length;
    let s = c.power + c.era * 1.5;
    if (owned === 2) s += 8;
    else if (owned === 1) s += 3;
    if (policy === 'merge' && owned >= 1) s += 4;
    return s;
  }

  function find(legal, pred) {
    return legal.find(pred) ?? null;
  }

  function choose(view, legal) {
    if (!legal.length) return null;
    const me = view.me;
    if (view.round !== memo.round) Object.assign(memo, { round: view.round, count: 0, sells: 0, refreshes: 0, risked: false, peeked: false });
    memo.count += 1;

    if (view.phase === 'select') return legal[0];

    if (view.phase === 'review') {
      if (!view.review?.peeked) {
        const peek = find(legal, (a) => a.type === 'reviewPeek');
        if (peek) return peek;
      }
      return find(legal, (a) => a.type === 'reviewDone');
    }

    const end = find(legal, (a) => a.type === 'endInvest');
    if (memo.count > MAX_ACTIONS_PER_ROUND) return end ?? legal[0];

    // 1. 보상 선택
    if (me.pendingReward) {
      const cands = me.pendingReward.candidates;
      const order = cands.map((c, i) => ({ c, i })).sort((x, y) => (y.c.kind === 'perk') - (x.c.kind === 'perk'));
      for (const { i } of order) {
        const a = find(legal, (x) => x.type === 'chooseReward' && x.index === i && x.replace === undefined);
        if (a) return a;
      }
      const rep = find(legal, (x) => x.type === 'chooseReward' && x.replace === 0);
      return rep ?? find(legal, (x) => x.type === 'skipReward');
    }

    // 2. 합성
    const merge = find(legal, (a) => a.type === 'merge');
    if (merge) return merge;

    // 3. 중앙은행 방향
    if (me.character === 'central_bank') {
      const field = me.field.filter(Boolean).map((u) => comp[u.cid].sector);
      const ind = field.filter((s) => s === 'industry').length;
      const fin = field.filter((s) => s === 'finance').length;
      const want = ind > fin ? 1 : fin > ind ? -1 : 0;
      if (me.cbDirection !== want) {
        const a = find(legal, (x) => x.type === 'setDirection' && x.dir === want);
        if (a) return a;
      }
    }

    // 4. 캐릭터 능력
    const ability = find(legal, (a) => a.type === 'useAbility');
    if (ability && (me.character !== 'mint' || view.round >= 2)) return ability;

    // 5. 주문
    const strongest = me.field.reduce((b, u, i) => (u && (b < 0 || unitValue(u) > unitValue(me.field[b])) ? i : b), -1);
    const order = find(legal, (a) => a.type === 'useOrder' && (a.target === undefined || a.target === strongest));
    if (order) return order;

    // 6. 시대 발전
    const adv = find(legal, (a) => a.type === 'advance');
    if (adv && view.costs) {
      const rec = rules.advanceRecommendRound[me.era - 1];
      if (view.costs.advance <= rules.advanceMinCost || view.round >= rec) return adv;
    }

    // 7. 배치: 예비 → 빈 필드, 약한 필드와 강한 예비 교환
    const emptyField = me.field.indexOf(null);
    const benchBest = me.bench.reduce((b, u, i) => (u && (b < 0 || unitValue(u) > unitValue(me.bench[b])) ? i : b), -1);
    if (benchBest >= 0) {
      if (emptyField >= 0) {
        const a = find(legal, (x) => x.type === 'move' && x.from.zone === 'bench' && x.from.idx === benchBest && x.to.zone === 'field' && x.to.idx === emptyField);
        if (a) return a;
      } else {
        const weakest = me.field.reduce((b, u, i) => (b < 0 || unitValue(u) < unitValue(me.field[b]) ? i : b), -1);
        if (unitValue(me.bench[benchBest]) > unitValue(me.field[weakest]) + 1) {
          const a = find(legal, (x) => x.type === 'move' && x.from.zone === 'bench' && x.from.idx === benchBest && x.to.zone === 'field' && x.to.idx === weakest);
          if (a) return a;
        }
      }
    }

    // 8. 구매
    const buys = legal.filter((a) => a.type === 'buy').map((a) => ({ a, s: scoreShopCard(view, me.shop[a.slot]) })).sort((x, y) => y.s - x.s);
    if (buys.length) return buys[0].a;

    // 9. 공간 부족 시 판매 (라운드당 최대 2회)
    const full = !me.field.includes(null) && !me.bench.includes(null);
    if (full && memo.sells < 2 && view.costs && me.gold >= Math.min(...view.costs.buy.filter((x) => x !== null), 99)) {
      const shopBest = Math.max(-1, ...me.shop.filter(Boolean).map((cid) => scoreShopCard(view, cid)));
      const all = [...me.bench.map((u, i) => ({ u, zone: 'bench', idx: i })), ...me.field.map((u, i) => ({ u, zone: 'field', idx: i }))].filter((x) => x.u && !x.u.golden);
      all.sort((x, y) => unitValue(x.u) - unitValue(y.u));
      if (all.length && shopBest > unitValue(all[0].u) + 3) {
        const a = find(legal, (x) => x.type === 'sell' && x.zone === all[0].zone && x.idx === all[0].idx);
        if (a) { memo.sells += 1; return a; }
      }
    }

    // 10. 위험 투자: 발전 비용이 조금 모자라면 (라운드 1회)
    if (!memo.risked && view.costs?.advance != null && me.life > 45) {
      const gap = view.costs.advance - me.gold;
      const rec = rules.advanceRecommendRound[me.era - 1];
      if (gap > 0 && gap <= 2 && view.round >= rec) {
        const a = find(legal, (x) => x.type === 'risk' && x.amount === gap);
        if (a) { memo.risked = true; return a; }
      }
    }

    // 11. 갱신 (라운드 최대 2회, 무료면 우선)
    const refresh = find(legal, (a) => a.type === 'refresh');
    if (refresh && memo.refreshes < 2 && view.costs && (view.costs.refresh === 0 || me.gold >= view.costs.refresh + rules.buyCost)) {
      memo.refreshes += 1;
      return refresh;
    }

    return end ?? legal[0];
  }

  return { choose, policy };
}

/** 두 AI가 한 경기를 끝까지 진행한다 (헤드리스 시뮬레이션·테스트용) */
export function playAiGame(engine, { seed, characters = null, policies = ['balanced', 'balanced'], maxSteps = 20000 } = {}) {
  const candidates = characters ? characters.map((c) => [c]) : undefined;
  let state = engine.createGame({ seed, mode: 'ai', candidates });
  const bots = [0, 1].map((i) => createBot(engine.catalog, { policy: policies[i] }));
  let steps = 0;
  while (state.phase !== 'ended') {
    if (++steps > maxSteps) throw new Error(`playAiGame: step limit exceeded (seed=${seed})`);
    let acted = false;
    for (const pid of [state.firstActor ?? 0, 1 - (state.firstActor ?? 0)]) {
      const legal = engine.legalActions(state, pid);
      if (!legal.length) continue;
      const action = bots[pid].choose(engine.view(state, pid), legal);
      const r = engine.apply(state, action);
      if (!r.ok) throw new Error(`AI illegal action ${JSON.stringify(action)}: ${r.error}`);
      state = r.state;
      acted = true;
      break;
    }
    if (!acted) throw new Error(`playAiGame: no legal action in phase ${state.phase}`);
  }
  return state;
}
