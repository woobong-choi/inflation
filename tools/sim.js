// 헤드리스 AI 대 AI 시뮬레이션 (FR-36 완주 확인, PRD 33절 밸런스 실험의 출발점).
// 사용: node tools/sim.js [경기 수=50] [시드 접두사=sim]
import { readFileSync } from 'node:fs';
import { createEngine } from '../src/engine/index.js';
import { playAiGame } from '../src/ai/bot.js';

const catalog = JSON.parse(readFileSync(new URL('../content/catalog.json', import.meta.url), 'utf8'));
const engine = createEngine(catalog);
const n = Number(process.argv[2] ?? 50);
const prefix = process.argv[3] ?? 'sim';
const chars = catalog.characters.map((c) => c.id);

const rows = [];
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  const pair = [chars[i % chars.length], chars[Math.floor(i / chars.length) % chars.length]];
  const s = playAiGame(engine, { seed: `${prefix}-${i}`, characters: pair });
  rows.push({
    rounds: s.round,
    winner: s.result.winner,
    reason: s.result.reason,
    eras: s.players.map((p) => p.era),
    era4At: s.players.map((p) => p.stats.advances.find((a) => a.era === 4)?.round ?? null),
    merges: s.players.map((p) => p.stats.merges),
    chars: pair,
  });
}
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const all = (f) => rows.flatMap(f);
const era4 = all((r) => r.era4At).filter((x) => x !== null);
console.log(JSON.stringify({
  games: n,
  ms: Date.now() - t0,
  avgRounds: avg(rows.map((r) => r.rounds)).toFixed(2),
  minRounds: Math.min(...rows.map((r) => r.rounds)),
  maxRounds: Math.max(...rows.map((r) => r.rounds)),
  draws: rows.filter((r) => r.winner === null).length,
  reasons: rows.reduce((m, r) => ((m[r.reason] = (m[r.reason] ?? 0) + 1), m), {}),
  era4Reached: `${era4.length}/${n * 2}`,
  avgEra4Round: avg(era4).toFixed(2),
  avgMerges: avg(all((r) => r.merges)).toFixed(2),
}, null, 2));
console.log('※ 봇 정책은 단순 휴리스틱이며, 수치는 PRD 33절 목표의 검증 결과가 아니다.');
