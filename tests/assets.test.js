import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { catalog } from './helpers.js';

const root = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');
const manifest = JSON.parse(read('assets/manifest.json'));

test('FR-42: 에셋은 assets/{characters,companies,rewards,eras,audio}로 분리되고 콘텐츠 ID에 빠짐없이 매핑', () => {
  const expect = {
    characters: catalog.characters.map((x) => x.id),
    companies: catalog.companies.map((x) => x.id),
    rewards: [...catalog.orders, ...catalog.perks].map((x) => x.id),
    eras: catalog.eras.map((e) => String(e.id)),
  };
  for (const [kind, ids] of Object.entries(expect)) {
    assert.deepEqual(Object.keys(manifest[kind]).sort(), [...ids].sort(), `${kind}: 누락 또는 남는 ID`);
    assert.equal(new Set(ids).size, ids.length, `${kind}: ID 중복`);
    for (const [id, rel] of Object.entries(manifest[kind])) {
      assert.ok(rel.startsWith(`assets/${kind}/`), `${kind}/${id}: 폴더 분리`);
      assert.ok(existsSync(new URL(rel, root)), `${rel} 파일 없음`);
    }
    // 폴더 안에 매니페스트에 없는 파일이 없어야 함
    const files = readdirSync(new URL(`assets/${kind}/`, root)).map((f) => `assets/${kind}/${f}`).sort();
    assert.deepEqual(files, Object.values(manifest[kind]).sort(), `${kind}: 매니페스트 밖 파일`);
  }
  assert.ok(existsSync(new URL(manifest.audio.cues, root)), '효과음 정의');
});

test('FR-42: 최소 수량 — 캐릭터 12·기업 24·보상 32·시대 배경 4', () => {
  assert.ok(Object.keys(manifest.characters).length >= 12);
  assert.ok(Object.keys(manifest.companies).length >= 24);
  assert.ok(Object.keys(manifest.rewards).length >= 32);
  assert.ok(Object.keys(manifest.eras).length >= 4);
});

test('FR-42/45: 일러스트는 로컬 WebP(크기 상한), 엠블럼은 외부 참조 없는 SVG — 카드 텍스트와 원화 분리', () => {
  // 원화(사용자 제공)에 글자가 없는지는 tools/gen_assets.py RASTER 표의 원본을 눈으로 확인했다(evidence 참고).
  for (const kind of ['characters', 'companies', 'rewards', 'eras', 'branding']) {
    for (const rel of Object.values(manifest[kind] ?? {})) {
      if (rel.endsWith('.webp')) {
        const buf = readFileSync(new URL(rel, root));
        assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', rel);
        assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', rel);
        assert.ok(buf.length < 120 * 1024, `${rel}: 단일 HTML 인라인용 크기 상한 120KiB 초과 (${buf.length})`);
        continue;
      }
      const svg = read(rel);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d .]+"/, rel);
      assert.ok(svg.trimEnd().endsWith('</svg>'), rel);
      assert.doesNotMatch(svg, /<(script|image|text|foreignObject|use)\b/i, `${rel}: 금지 요소`);
      assert.doesNotMatch(svg, /(href|src)\s*=|url\((?!#)/i, `${rel}: 외부 참조`);
    }
  }
});

test('FR-43/42: 효과음 정의는 UI가 쓰는 모든 이름을 갖는다', () => {
  const cues = JSON.parse(read(manifest.audio.cues));
  for (const name of ['buy', 'sell', 'refresh', 'merge', 'reward', 'advance', 'resolve', 'error', 'win', 'lose']) {
    assert.ok(Array.isArray(cues[name]?.notes) && cues[name].notes.length > 0, name);
    assert.ok(cues[name].dur > 0 && cues[name].dur < 1, name);
  }
});

test('FR-34: 캐릭터 선택 화면의 추천 전략 문구가 모든 경제 주체에 있음', () => {
  for (const c of catalog.characters) assert.ok(typeof c.strategy === 'string' && c.strategy.length >= 20, c.id);
});
