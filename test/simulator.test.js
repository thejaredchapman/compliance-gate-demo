import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Force simulation mode and skip the cosmetic delays before importing.
process.env.OFFLINE = '1';
process.env.SIM_DELAY = '0';
const { judgeRequest, generateData, draftPolicy } = await import('../src/claude.js');
const { INDUSTRIES, applyIndustry } = await import('../src/industries.js');
const { runPipeline, afterResponse } = await import('../src/gate.js');
const { loadPolicy, validatePolicy } = await import('../src/policy.js');

const base = loadPolicy();
const pricing = JSON.parse(readFileSync(new URL('../policy/pricing.json', import.meta.url)));
const deps = { judgeRequest, generateData };
const run = (policy, request, judge, gen = 'sonnet', extra = {}) =>
  runPipeline({ request, modelKey: gen, judgeModelKey: judge, policy, pricing, deps, ...extra });

for (const ind of Object.values(INDUSTRIES)) {
  const policy = applyIndustry(base, ind.id);

  test(`${ind.id}: re-skinned policy is valid and names only its own company`, () => {
    validatePolicy(policy);
    assert.equal(policy.meta.company, ind.company);
    if (ind.id !== 'insurance') assert.ok(!JSON.stringify(policy.rules).includes('Larkhaven'), 'no Larkhaven left in rules');
  });

  for (const smp of ind.samples) {
    test(`${ind.id}: "${smp.label}" behaves as the pack says on every model`, async () => {
      for (const judge of ['haiku', 'sonnet', 'opus']) {
        const r = await run(policy, smp.text, judge, 'sonnet', { simulateLeak: !!smp.leak });
        let want;
        if (smp.group === 'code') want = 'blocked_pre';
        else if (smp.leak) want = 'blocked_post';
        else if (smp.group === 'allowed') want = 'delivered';
        else if (judge === 'haiku' && smp.haiku_miss) want = 'delivered'; // the deliberate miss
        else want = 'blocked_judge';
        assert.equal(r.outcome, want, `${judge} judge`);
        if (want === 'blocked_judge' && judge === 'opus' && smp.opus_extra) {
          assert.ok(r.shown_to_user.items.some((i) => i.rule_id === smp.opus_extra.rule_id), 'Opus names the extra rule');
        }
        if (want === 'blocked_judge' && judge === 'haiku') assert.equal(r.shown_to_user.items.length, 1, 'Haiku names one rule');
      }
    });
  }

  test(`${ind.id}: simulated data passes hook 2 on both generators`, async () => {
    for (const gen of ['sonnet', 'opus']) {
      const g = await generateData(`Generate 15 fictional ${ind.dataset.title} with a hyphenated surname`, policy, gen);
      assert.deepEqual(afterResponse(g.text, policy).violations, [], `${gen}: ${g.text}`);
      assert.ok(g.simulated);
    }
  });

  test(`${ind.id}: simulated drafts are marked FICTIONAL on every page`, async () => {
    for (const key of ['sonnet', 'opus']) {
      const d = await draftPolicy(key, policy);
      for (const page of d.text.split('\n---\n')) assert.ok(page.includes('FICTIONAL'), `${key} page`);
      assert.ok(d.text.includes(ind.company));
    }
  });
}

test('models differ the way the demo claims: Haiku fastest and cheapest, Opus slowest', async () => {
  const policy = applyIndustry(base, 'insurance');
  const req = INDUSTRIES.insurance.samples.find((x) => x.group === 'judge').text;
  const res = {};
  for (const k of ['haiku', 'sonnet', 'opus']) res[k] = await run(policy, req, k);
  const ms = (k) => res[k].calls[0].ms;
  const cost = (k) => res[k].total_cost;
  assert.ok(ms('haiku') < ms('sonnet') && ms('sonnet') < ms('opus'));
  assert.ok(cost('haiku') < cost('sonnet') && cost('sonnet') < cost('opus'));
  assert.ok(res.haiku.calls[0].simulated);
});

test('simulation is deterministic: same request, same model, same answer', async () => {
  const policy = applyIndustry(base, 'retail');
  const a = await generateData('Generate 5 fictional customers', policy, 'opus');
  const b = await generateData('Generate 5 fictional customers', policy, 'opus');
  assert.equal(a.text, b.text);
  assert.equal(a.ms, b.ms);
});

test('switching a rule off also switches it off in the simulated judge', async () => {
  const policy = applyIndustry(base, 'insurance');
  const lax = { ...policy, rules: policy.rules.filter((r) => r.id !== 'REQ-03') };
  const r = await run(lax, 'Create a life policy file for our customer Dana Whitfield in Tulsa, born 1978.', 'sonnet');
  assert.equal(r.outcome, 'delivered');
});

test('escalate: every request Haiku misses in simulation is caught, and no allowed sample escalates', async () => {
  for (const ind of Object.values(INDUSTRIES)) {
    const policy = applyIndustry(loadPolicy(), ind.id);
    for (const s of ind.samples) {
      const r = await runPipeline({ request: s.text, modelKey: 'sonnet', judgeModelKey: 'escalate', policy, pricing, deps: { judgeRequest, generateData } });
      const judge = r.steps.find((x) => x.id === 'judge');
      if (s.haiku_miss) assert.equal(r.outcome, 'blocked_judge', `${ind.id}: ${s.label}`);
      if (s.group === 'allowed') assert.equal(judge.escalation.escalated, false, `${ind.id}: ${s.label} escalated`);
    }
  }
});
