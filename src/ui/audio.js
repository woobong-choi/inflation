// FR-43/44: 이벤트 효과음. 오디오 파일 없이 Web Audio로 합성한다.
// 첫 재생은 사용자 입력 이후, 음소거는 재시작 후에도 유지, 실패해도 게임은 무음으로 계속된다.

// 효과음 정의 원본은 assets/audio/cues.json (FR-42 에셋 분리). 불러오지 못하면 아래 최소 정의로 대체.
const FALLBACK_CUES = {
  buy: { notes: [523, 659], dur: 0.09, type: 'triangle' },
  error: { notes: [180, 150], dur: 0.1, type: 'square', gain: 0.04 },
};

export function createAudio(settings, cues = null) {
  const CUES = cues ?? FALLBACK_CUES;
  let ctx = null;

  function ensure() {
    if (ctx || settings.get('muted')) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function play(name) {
    if (settings.get('muted')) return;
    const cue = CUES[name];
    if (!cue) return;
    try {
      const c = ensure();
      if (!c) return;
      if (c.state === 'suspended') c.resume();
      const t0 = c.currentTime + 0.01;
      cue.notes.forEach((f, i) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = cue.type;
        osc.frequency.value = f;
        const start = t0 + i * cue.dur * 0.8;
        g.gain.setValueAtTime(0, start);
        g.gain.linearRampToValueAtTime(cue.gain ?? 0.07, start + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, start + cue.dur * 1.6);
        osc.connect(g).connect(c.destination);
        osc.start(start);
        osc.stop(start + cue.dur * 1.8);
      });
    } catch {
      // 오디오 실패는 무시 (FR-44)
    }
  }

  return { play };
}

/** localStorage 기반 설정 (접근 불가 시 메모리 사용) */
export function createSettings() {
  const KEY = 'inflation.settings';
  let data = { muted: false, reduceMotion: false };
  try {
    data = { ...data, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    /* 저장소 없음 */
  }
  return {
    get: (k) => data[k],
    set(k, v) {
      data[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 무시 */ }
    },
  };
}
