// 경기 세션: 엔진 상태를 보관하고, 화면에는 현재 시점 플레이어의 뷰만 넘긴다 (FR-04).
// 모드: 'ai' (사람=0, AI=1) / 'local' (두 사람 교대, FR-37) / 'tutorial' (사람=0, 수동적 상대)

import { createBot } from '../ai/bot.js';

const MAX_AUTOMATION = 2000;

function passiveBot() {
  const order = ['skipReward', 'reviewDone', 'endInvest'];
  return {
    choose(view, legal) {
      if (view.phase === 'select') return legal[0];
      for (const t of order) {
        const a = legal.find((x) => x.type === t);
        if (a) return a;
      }
      return legal[0];
    },
  };
}

export class Session {
  constructor(engine, { mode = 'ai', seed, state = null, candidates } = {}) {
    this.engine = engine;
    this.mode = mode;
    this.state = state ?? engine.createGame({ seed: seed ?? `g-${Date.now()}`, mode, candidates });
    this.aiPids = mode === 'local' ? [] : [1];
    this.bots = { 1: mode === 'tutorial' ? passiveBot() : createBot(engine.catalog) };
    this.viewer = 0;
    this.handoff = null; // 로컬 2인: { to } — 확인 전까지 화면을 가린다
    this.queue = []; // 연출 대기열: { type: 'resolve' | 'era', ... }
    this.listeners = new Set();
    this.runAutomation();
    this.updateViewer(true);
  }

  view() {
    return this.engine.view(this.state, this.viewer);
  }

  /** 불가 행동의 이유 (UI 비활성화 문구) */
  why(action) {
    return this.engine.check(this.state, { ...action, pid: this.viewer });
  }

  act(action) {
    if (this.handoff) return { ok: false, error: '다음 플레이어의 확인이 필요합니다' };
    const r = this.engine.apply(this.state, { ...action, pid: this.viewer });
    if (!r.ok) return r;
    this.state = r.state;
    this.collect(r.events);
    this.runAutomation();
    this.updateViewer();
    return r;
  }

  confirmHandoff() {
    if (!this.handoff) return;
    this.viewer = this.handoff.to;
    this.handoff = null;
  }

  /** 지금 화면을 가진 플레이어의 연출만 꺼낸다 (로컬 2인: 결산은 각자 자기 뷰로 한 번씩, FR-33/37) */
  shiftQueue() {
    if (this.state.phase === 'ended') {
      // 경기 종료 후에는 다른 플레이어 몫의 결산을 남기지 않는다 (결과 화면에 양측 통계가 있음)
      this.queue = this.queue.filter((q) => q.for === undefined || q.for === this.viewer);
    }
    const i = this.queue.findIndex((q) => q.for === undefined || q.for === this.viewer);
    return i < 0 ? undefined : this.queue.splice(i, 1)[0];
  }

  get isHumanTurnAvailable() {
    return this.state.phase !== 'ended' && this.engine.legalActions(this.state, this.viewer).length > 0;
  }

  collect(events) {
    for (const e of events) {
      if (e.type === 'resolve') {
        if (this.mode === 'local') for (const pid of [0, 1]) this.queue.push({ type: 'resolve', round: e.round, for: pid });
        else this.queue.push({ type: 'resolve', round: e.round });
      }
      if (e.type === 'advance' && !this.aiPids.includes(e.pid)) this.queue.push({ type: 'era', pid: e.pid, era: e.era, for: e.pid });
      if (e.type === 'gameEnd') this.queue.push({ type: 'end' });
    }
    this.lastEvents = events;
  }

  canAiAct(pid) {
    const s = this.state;
    const p = s.players[pid];
    if (s.phase === 'select') return !p.character;
    if (s.phase === 'review') return s.review.pending.includes(pid);
    if (s.phase !== 'invest' || p.done) return false;
    // 선행 행동은 라운드마다 교대: AI가 후공이면 사람의 투자 종료를 기다린다
    const human = 1 - pid;
    return s.firstActor === pid || s.players[human].done;
  }

  runAutomation() {
    for (let i = 0; i < MAX_AUTOMATION; i++) {
      let acted = false;
      for (const pid of this.aiPids) {
        if (!this.canAiAct(pid)) continue;
        const legal = this.engine.legalActions(this.state, pid);
        if (!legal.length) continue;
        const action = this.bots[pid].choose(this.engine.view(this.state, pid), legal);
        const r = this.engine.apply(this.state, action);
        if (!r.ok) throw new Error(`AI 불법 행동: ${r.error}`);
        this.state = r.state;
        this.collect(r.events);
        acted = true;
        break;
      }
      if (!acted) return;
    }
    throw new Error('AI 자동 진행 안전 한도 초과');
  }

  /** 지금 행동해야 할 사람 */
  currentHuman() {
    const s = this.state;
    const humans = this.mode === 'local' ? [0, 1] : [0];
    if (s.phase === 'select') return humans.find((pid) => !s.players[pid].character) ?? this.viewer;
    if (s.phase === 'review') return humans.find((pid) => s.review.pending.includes(pid)) ?? this.viewer;
    if (s.phase === 'invest') {
      // 로컬 2인: 사용자 결정(2026-12-10)으로 투자 순서는 항상 플레이어 1 → 2, 2의 투자 종료 후 결산.
      // 라운드 시작 상점 배정 순서(firstActor 교대, 엔진)는 그대로 둔다. DEV_NOTES 참고.
      const order = (this.mode === 'local' ? [0, 1] : [s.firstActor, 1 - s.firstActor]).filter((pid) => humans.includes(pid));
      return order.find((pid) => !s.players[pid].done) ?? this.viewer;
    }
    return this.viewer;
  }

  updateViewer(initial = false) {
    const next = this.currentHuman();
    if (next === this.viewer) return;
    if (this.mode === 'local') this.handoff = { to: next, initial };
    else this.viewer = next;
  }
}
