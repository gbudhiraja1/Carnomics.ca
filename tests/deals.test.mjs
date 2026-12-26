import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as lib from '../src/lib/deals.mjs';

const deals = JSON.parse(readFileSync(new URL('../src/data/deals.json', import.meta.url)));

test('every deal is complete and sourced', () => {
  assert.equal(new Set(deals.map((d) => d.id)).size, deals.length, 'ids are unique');
  for (const d of deals) {
    assert.equal(d.condition, 'new', d.id);
    assert.ok(lib.CATEGORIES.includes(d.category), `${d.id}: category`);
    assert.ok(d.priceBasis in lib.PRICE_BASIS, `${d.id}: price basis`);
    assert.ok(d.price > 0, `${d.id}: price`);
    assert.ok(d.cash || d.finance, `${d.id}: needs an offer`);
    assert.ok(!d.cash || d.cash < d.price * 0.5, `${d.id}: implausible discount`);
    assert.match(d.month, /^\d{4}-\d{2}$/, d.id);
    assert.match(d.checked, /^\d{4}-\d{2}-\d{2}$/, d.id);
    if (d.expires !== null) assert.match(d.expires, /^\d{4}-\d{2}-\d{2}$/, d.id);
    if (d.regions && d.regions !== 'national') for (const r of d.regions) assert.ok(r in lib.PROVINCES, `${d.id}: ${r}`);
    assert.ok(d.sources.length > 0 && d.sources.every((s) => s.label && s.url.startsWith('https://')), `${d.id}: sources`);
  }
});

const sample = { price: 40000, cash: 10000, finance: null, regions: ['ON'], expires: null, month: '2027-02' };

test('discount and price band use the price after cash', () => {
  assert.equal(lib.percentOff(sample), 25);
  assert.equal(lib.netPrice(sample), 30000);
  assert.equal(lib.priceBand(sample), 'under-40');
  assert.equal(lib.priceBand({ ...sample, cash: null }), '40-60');
});

test('offers end on their stated date, or at month end', () => {
  assert.equal(lib.lastDay(sample), '2027-02-28');
  assert.equal(lib.isLive({ ...sample, expires: '2027-01-04' }, '2027-01-04'), true);
  assert.equal(lib.isLive({ ...sample, expires: '2027-01-04' }, '2027-01-05'), false);
  assert.equal(lib.today(new Date('2027-01-05T03:00:00Z')), '2027-01-04');
});

test('cash discounts rank ahead of finance offers', () => {
  const fin = { price: 30000, cash: null, finance: { rate: 0, months: 60 } };
  const longer = { ...fin, finance: { rate: 0, months: 84 } };
  assert.deepEqual([fin, longer, sample].sort(lib.byDiscount), [sample, longer, fin]);
});

test('regions', () => {
  assert.equal(lib.availableIn(sample, 'ON'), true);
  assert.equal(lib.availableIn(sample, 'QC'), false);
  assert.equal(lib.availableIn({ regions: 'national' }, 'QC'), true);
  assert.equal(lib.availableIn({ regions: null }, 'QC'), true);
});
