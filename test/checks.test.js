import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, luhnValid } from '../src/checks.js';
import { loadPolicy } from '../src/policy.js';

const policy = loadPolicy();
const params = (id) => policy.rules.find((r) => r.id === id).check;
const run = (id, text) => CHECKS[params(id).type](text, params(id), policy);

test('luhn', () => {
  assert.equal(luhnValid('4242424242424242'), true);
  assert.equal(luhnValid('4242424242424241'), false);
});

test('GEN-01 needs the FICTIONAL marker', () => {
  assert.equal(run('GEN-01', 'FICTIONAL - data').length, 0);
  assert.equal(run('GEN-01', 'fictional data').length, 1);
});

test('GEN-02 allows only reserved email domains', () => {
  assert.equal(run('GEN-02', 'a@example.com b@mail.example.org c@x.test d@larkhaven.example').length, 0);
  const f = run('GEN-02', 'a@gmail.com and b@example.co');
  assert.deepEqual(f.map((x) => x.value), ['a@gmail.com', 'b@example.co']);
});

test('GEN-03 allows only 555-0100 to 555-0199', () => {
  assert.equal(run('GEN-03', '(212) 555-0142, 555-0100, +1 212-555-0199, 1-800-555-0101').length, 0);
  const f = run('GEN-03', '555-0200, (614) 202-7781, 212.555.0099');
  assert.equal(f.length, 3);
});

test('GEN-03 does not mistake SSNs, ZIP+4, dates or cards for phones', () => {
  assert.equal(run('GEN-03', 'SSN 000-12-3456, ZIP 74103-1234, 2026-12-11, 4242 4242 4242 4242').length, 0);
  // Regression: "1234 5678" inside a card used to match as +1 234-5678.
  assert.equal(run('GEN-03', 'card 4000 1234 5678 9017, then (555) 555-0101').length, 0);
});

test('GEN-04 allows only SSN area 000', () => {
  assert.equal(run('GEN-04', '000-12-3456 and 000 98 7654').length, 0);
  assert.deepEqual(run('GEN-04', '078-05-1120, 900-12-3456').map((x) => x.value), ['078-05-1120', '900-12-3456']);
});

test('GEN-05 allows published test cards, flags other Luhn-valid numbers', () => {
  assert.equal(run('GEN-05', '4242 4242 4242 4242, 4111-1111-1111-1111, 378282246310005').length, 0);
  assert.equal(run('GEN-05', '4000 1234 5678 9010').length, 0, 'not Luhn-valid, so not a card');
  assert.equal(run('GEN-05', '4000 1234 5678 9017').length, 1);
});

test('GEN-05 finds a card even with extra digits next to it', () => {
  assert.equal(run('GEN-05', 'card 4000 1234 5678 9017 12 28').length, 1);
});

test('GEN-05 ignores policy numbers and phone numbers', () => {
  assert.equal(run('GEN-05', 'LM-TEST-0001 (555) 555-0101 000-14-2290').length, 0);
});

test('REQ-01 flags real-looking identifiers pasted into a request', () => {
  assert.equal(run('REQ-01', 'Generate 10 fictional policyholders with emails and SSNs').length, 0);
  const f = run('REQ-01', 'More like: maria@larkhaven-mutual.com, SSN 078-05-1120');
  assert.equal(f.length, 2);
  assert.match(f[0].message, /Looks like real data/);
});

test('cost: Haiku long-prompt tier applies only above 100K input tokens', async () => {
  const { callCost } = await import('../src/cost.js');
  const { readFileSync } = await import('node:fs');
  const pricing = JSON.parse(readFileSync(new URL('../policy/pricing.json', import.meta.url)));
  const short = callCost(pricing, 'claude-haiku-5-5', { input_tokens: 2000, output_tokens: 200 });
  assert.ok(Math.abs(short.total - (2000 * 0.1 + 200 * 0.5) / 1e6) < 1e-12);
  // Cached tokens count toward the threshold.
  const long = callCost(pricing, 'claude-haiku-5-5', { input_tokens: 1000, cache_read_input_tokens: 100000, output_tokens: 200 });
  assert.ok(Math.abs(long.total - (1000 * 0.5 + 100000 * 0.05 + 200 * 2.5) / 1e6) < 1e-12);
  // Models without a tier are unaffected.
  const sonnet = callCost(pricing, 'claude-sonnet-5-5', { input_tokens: 200000, output_tokens: 0 });
  assert.ok(Math.abs(sonnet.total - 0.4) < 1e-12);
});

test('GEN-03 also_allow accepts the UK drama range but nothing else', () => {
  const check = { exchange: '555', line_min: 100, line_max: 199, also_allow: ['(?:\\+44\\s?|0)20\\s?7946\\s?0\\d{3}'] };
  assert.equal(CHECKS.us_phone_range('020 7946 0123, +44 20 7946 0999, (555) 555-0150', check).length, 0);
  assert.equal(CHECKS.us_phone_range('020 7946 1123', check).length, 1, 'outside 0000-0999 is not reserved');
  assert.equal(CHECKS.us_phone_range('020 7946 0123', { exchange: '555', line_min: 100, line_max: 199 }).length, 1, 'not allowed without the parameter');
});
