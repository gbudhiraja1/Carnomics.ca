import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneNumber } from '../src/lib/phone.mjs';
import { toCsv } from '../src/lib/csv.mjs';

test('phone numbers are stored in international form', () => {
  for (const ok of ['416 555 0123', '(416) 555-0123', '1-416-555-0123', '+1 416 555 0123']) assert.equal(phoneNumber(ok), '+14165550123');
  assert.equal(phoneNumber('+44 20 7946 0958'), '+442079460958');
  for (const bad of ['', '555 0123', '016 555 0123', '+12', '416 555 01234']) assert.equal(phoneNumber(bad), null, bad);
});

test('CSV cells are quoted, and cannot run as formulas', () => {
  const csv = toCsv([['A', (r) => r.a], ['B', (r) => r.b]], [
    { a: 'x, "y"', b: null }, { a: '=HYPERLINK("http://x")', b: '+14165550123' }, { a: '-5', b: '@cmd' },
  ]);
  assert.equal(csv, '\uFEFFA,B\r\n"x, ""y""",\r\n"\'=HYPERLINK(""http://x"")",+14165550123\r\n-5,\'@cmd');
});
