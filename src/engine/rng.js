// FR-02: 시드 해시 기반 xorshift32. 스트림 상태는 JSON 직렬화 가능한 { s } 객체이며 게임 상태 안에 저장된다.
// Math.random()은 엔진 어디에서도 사용하지 않는다.

export function hashSeed(input) {
  // FNV-1a 32bit
  let h = 0x811c9dc5;
  const str = String(input);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h === 0 ? 0x9e3779b9 : h;
}

export function makeStream(seed, label) {
  return { s: hashSeed(`${seed}::${label}`) };
}

export function nextU32(stream) {
  let x = stream.s >>> 0;
  x = (x ^ (x << 13)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ (x << 5)) >>> 0;
  stream.s = x;
  return x;
}

/** 0 이상 n 미만 정수 */
export function randInt(stream, n) {
  if (n <= 0) throw new Error('randInt: n must be positive');
  return Math.floor((nextU32(stream) / 4294967296) * n);
}

/** 정수 가중치 목록에서 인덱스 하나를 뽑는다. 합이 0이면 -1. */
export function pickWeighted(stream, weights) {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return -1;
  let r = randInt(stream, total);
  for (let i = 0; i < weights.length; i++) {
    if (r < weights[i]) return i;
    r -= weights[i];
  }
  return weights.length - 1;
}

export function pickOne(stream, list) {
  return list.length ? list[randInt(stream, list.length)] : undefined;
}

export function shuffle(stream, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(stream, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
