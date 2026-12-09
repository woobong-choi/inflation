import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalog, ctx } from './helpers.js';

test('catalog: 기업 24·주문 16·강화 16·경제 주체 12 = 도감 68항목', () => {
  assert.equal(catalog.companies.length, 24);
  assert.equal(catalog.orders.length, 16);
  assert.equal(catalog.perks.length, 16);
  assert.equal(catalog.characters.length, 12);
  const ids = [...catalog.companies, ...catalog.orders, ...catalog.perks, ...catalog.characters].map((x) => x.id);
  assert.equal(ids.length, 68);
  assert.equal(new Set(ids).size, 68, 'ID 중복');
});

test('catalog: 시대별 기업 6종, 주문 4·강화 4종', () => {
  for (const e of [1, 2, 3, 4]) {
    assert.equal(catalog.companies.filter((c) => c.era === e).length, 6);
    assert.equal(catalog.orders.filter((c) => c.era === e).length, 4);
    assert.equal(catalog.perks.filter((c) => c.era === e).length, 4);
  }
});

test('FR-08 catalog: 총 복제 수 174', () => {
  assert.equal(ctx.totalCopies, 174);
});

test('catalog: 모든 카드가 효과 텍스트·수치·이야기를 가진다', () => {
  for (const c of catalog.companies) {
    assert.ok(c.effect && c.golden && c.story && c.values, c.id);
    assert.ok(['industry', 'finance', 'commodity'].includes(c.sector), c.id);
  }
  for (const c of [...catalog.orders, ...catalog.perks]) assert.ok(c.effect && c.story && c.values, c.id);
  for (const c of catalog.characters) {
    assert.equal(c.effects.length, 4, c.id);
    assert.equal(c.eraValues.length, 4, c.id);
  }
});
