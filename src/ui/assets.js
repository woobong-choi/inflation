// FR-42/44: 콘텐츠 ID → 그림. 빌드본은 #asset-data(data URI 인라인), 개발 원본은 assets/manifest.json 경로를 쓴다.
// 그림은 장식일 뿐: 불러오지 못해도 카드 이름·계열·설명 텍스트로 구별되며 게임 상태에 영향이 없다.

import { h } from './dom.js';

/** { art: { kind: { id: url } }, audio: cues | null } — 실패하면 빈 값 (그림 없이 진행) */
export async function loadAssets() {
  const inline = document.getElementById('asset-data');
  if (inline) {
    try { return { ...JSON.parse(inline.textContent), failed: new Set() }; } catch { return { art: {}, audio: null, failed: new Set() }; }
  }
  try {
    const manifest = await (await fetch('assets/manifest.json', { cache: 'no-cache' })).json();
    let audio = null;
    try { audio = await (await fetch(manifest.audio.cues, { cache: 'no-cache' })).json(); } catch { audio = null; }
    // 절대 주소로 바꾼다: CSS 변수(--era-art)에 넣은 상대 url()은 페이지가 아니라 스타일시트 기준으로 풀려 404가 난다
    const art = {};
    for (const [kind, map] of Object.entries(manifest)) {
      if (kind === 'audio') continue;
      art[kind] = Object.fromEntries(Object.entries(map).map(([id, rel]) => [id, new URL(rel, document.baseURI).href]));
    }
    return { art, audio, failed: new Set() };
  } catch {
    return { art: {}, audio: null, failed: new Set() };
  }
}

/**
 * 그림 요소. 주소가 없거나 로딩에 실패하면 대체 표시(.art-missing: 계열 기호·단색)로 바뀐다.
 * kind: characters | companies | rewards | eras
 */
export function art(assets, kind, id, { cls = '', glyph = '' } = {}) {
  const url = assets?.art?.[kind]?.[id];
  const fallback = () => h('span', { class: `art art-missing ${cls}`, 'aria-hidden': 'true' }, glyph);
  // 한 번 실패한 주소는 다시 그릴 때 재요청하지 않고 바로 대체 표시 (깜빡임·반복 요청 방지)
  if (!url || assets.failed?.has(url)) return fallback();
  const img = h('img', { class: `art ${cls}`, src: url, alt: '', draggable: 'false', decoding: 'async' });
  img.addEventListener('error', () => { assets.failed?.add(url); img.replaceWith(fallback()); }, { once: true });
  return img;
}
