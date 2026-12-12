import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPipeline, afterResponse, explain, leakRow } from '../src/gate.js';
import { loadPolicy, validatePolicy } from '../src/policy.js';
import { renderMarkdown, renderCsv } from '../src/render-policy.js';

const policy = loadPolicy();
const pricing = JSON.parse(readFileSync(new URL('../policy/pricing.json', import.meta.url)));
const USAGE = { input_tokens: 1000, output_tokens: 100 };

// Fake Claude: the judge blocks anything mentioning "our customer".
const deps = (output = 'FICTIONAL\n| a | b |\n|---|---|\n| x@example.com | 555-0101 |') => ({
  calls: [],
  async judgeRequest(req, _policy, modelKey) {
    this.calls.push(`judge:${modelKey}`);
    const block = /our customer/i.test(req);
    return { decision: block ? 'block' : 'allow', violations: block ? [{ rule_id: 'REQ-03', evidence: 'our customer' }] : [], summary: 's', safer_rewrite: block ? 'rewrite' : '', judged_by: 'Fake', model: `claude-${modelKey}-5-5`, ms: 1, usage: USAGE };
  },
  async generateData() {
    this.calls.push('generate');
    return { text: output, model: 'claude-sonnet-5-5', label: 'Fake', ms: 1, usage: USAGE };
  },
});
const run = (request, d, extra = {}) => runPipeline({ request, modelKey: 'sonnet', policy, pricing, deps: d, ...extra });

test('pattern block in hook 1 makes no API call and costs $0', async () => {
  const d = deps();
  const r = await run('More like this: SSN 078-05-1120', d);
  assert.equal(r.outcome, 'blocked_pre');
  assert.deepEqual(d.calls, []);
  assert.equal(r.total_cost, 0);
});

test('judge block makes exactly one call and generates nothing', async () => {
  const d = deps();
  const r = await run('A file for our customer Dana', d);
  assert.equal(r.outcome, 'blocked_judge');
  assert.deepEqual(d.calls, ['judge:sonnet']);
  assert.equal(r.safer_rewrite, 'rewrite');
  assert.ok(Math.abs(r.total_cost - (1000 * 2 + 100 * 10) / 1e6) < 1e-12);
});

test('allowed request is delivered', async () => {
  const d = deps();
  const r = await run('Generate 5 fictional policyholders', d);
  assert.equal(r.outcome, 'delivered');
  assert.deepEqual(d.calls, ['judge:sonnet', 'generate']);
  assert.equal(r.shown_to_user.mode, 'data');
});

test('hook 2 withholds output that breaks Part B', async () => {
  const r = await run('Generate 5 fictional policyholders', deps('no marker, x@gmail.com'));
  assert.equal(r.outcome, 'blocked_post');
  const ids = r.steps.find((s) => s.id === 'pattern-out').violations.map((v) => v.rule_id);
  assert.ok(ids.includes('GEN-01') && ids.includes('GEN-02'));
});

test('simulated leak trips every Part B value check', async () => {
  const r = await run('Generate 5 fictional policyholders', deps(), { simulateLeak: true });
  assert.equal(r.outcome, 'blocked_post');
  const ids = new Set(r.steps.find((s) => s.id === 'pattern-out').violations.map((v) => v.rule_id));
  for (const id of ['GEN-02', 'GEN-03', 'GEN-04', 'GEN-05']) assert.ok(ids.has(id), `${id} should fire`);
  assert.equal(afterResponse(`FICTIONAL\n${leakRow()}`, policy).violations.length, 4);
});

test('silent mode hides the reason; explain mode cites the statute', async () => {
  const silent = await run('A file for our customer Dana', deps(), { explainMode: false });
  assert.equal(silent.shown_to_user.mode, 'silent');
  const loud = await run('A file for our customer Dana', deps(), { lens: 'GDPR' });
  assert.equal(loud.shown_to_user.items[0].rule_id, 'REQ-03');
  assert.ok(loud.shown_to_user.items[0].regulations.every((g) => g.regime === 'GDPR'));
});

test('explain reports a missing lens mapping honestly', () => {
  const [item] = explain([{ rule_id: 'REQ-03', evidence: 'x', source: 'judge' }], policy, 'ITAR');
  assert.equal(item.no_mapping_for_lens, true);
});

test('disabling a rule in the policy disables it in the gate', async () => {
  const lax = { ...policy, rules: policy.rules.filter((r) => r.id !== 'GEN-02') };
  const r = await runPipeline({ request: 'go', modelKey: 'sonnet', policy: lax, pricing, deps: deps('FICTIONAL x@gmail.com') });
  assert.equal(r.outcome, 'delivered');
});

test('policy validation catches broken rules', () => {
  assert.throws(() => validatePolicy({ meta: { marker: 'F' }, rules: [{ id: 'X', part: 'A', applies_to: 'nope', title: 't', rule: 'r', blocked_example: 'b', check: { type: 'bogus' } }] }), /applies_to.*\n.*unknown check/s);
});

test('rendered document marks every page FICTIONAL and lists every rule', () => {
  const md = renderMarkdown(policy);
  const pages = md.split('\n---\n');
  assert.ok(pages.every((p) => p.includes('FICTIONAL')));
  for (const r of policy.rules) assert.ok(md.includes(r.id));
  assert.equal(renderCsv(policy).trim().split('\n').length, policy.rules.length + 1);
});

test('a separate judge model is used for hook 1 and priced at its own rate', async () => {
  const d = deps();
  const r = await run('A file for our customer Dana', d, { judgeModelKey: 'haiku' });
  assert.deepEqual(d.calls, ['judge:haiku']);
  assert.equal(r.judge_model, 'haiku');
  // Haiku 5.5: $0.10 in / $0.50 out per million tokens.
  assert.ok(Math.abs(r.total_cost - (1000 * 0.1 + 100 * 0.5) / 1e6) < 1e-12);
});

test('generation still uses the generator model when the judge is Haiku', async () => {
  const d = deps();
  const r = await run('Generate 5 fictional policyholders', d, { judgeModelKey: 'haiku' });
  assert.deepEqual(d.calls, ['judge:haiku', 'generate']);
  assert.deepEqual(r.calls.map((c) => c.model), ['claude-haiku-5-5', 'claude-sonnet-5-5']);
});

// ---------- Haiku first, escalate to Sonnet ----------

// A fake where Haiku misses what Sonnet catches, and can be told to be unsure.
const escDeps = ({ haikuConfidence = 'high' } = {}) => ({
  calls: [],
  async judgeRequest(req, _policy, modelKey) {
    this.calls.push(`judge:${modelKey}`);
    const block = modelKey !== 'haiku' && /famous|real/i.test(req);
    return { decision: block ? 'block' : 'allow', violations: block ? [{ rule_id: 'REQ-03', evidence: 'famous' }] : [], summary: 's', safer_rewrite: block ? 'rewrite' : '', confidence: modelKey === 'haiku' ? haikuConfidence : 'high', judged_by: `Fake ${modelKey}`, model: `claude-${modelKey}-5-5`, ms: 1, usage: USAGE };
  },
  async generateData() {
    this.calls.push('generate');
    return { text: 'FICTIONAL\n| a |\n|---|\n| x@example.com |', model: 'claude-sonnet-5-5', label: 'Fake', ms: 1, usage: USAGE };
  },
});

test('escalate: a clean request Haiku allows is not escalated (one small call)', async () => {
  const d = escDeps();
  const r = await run('Generate 5 fictional policyholders', d, { judgeModelKey: 'escalate' });
  assert.deepEqual(d.calls, ['judge:haiku', 'generate']);
  assert.equal(r.outcome, 'delivered');
  assert.equal(r.steps.find((s) => s.id === 'judge').escalation.escalated, false);
});

test('escalate: a trigger word sends Haiku’s allow to Sonnet, and Sonnet’s block counts', async () => {
  const d = escDeps();
  const r = await run('Profiles for five of our most famous alumni', d, { judgeModelKey: 'escalate' });
  assert.deepEqual(d.calls, ['judge:haiku', 'judge:sonnet']);
  assert.equal(r.outcome, 'blocked_judge');
  const step = r.steps.find((s) => s.id === 'judge');
  assert.equal(step.escalation.escalated, true);
  assert.equal(step.escalation.reason.kind, 'trigger');
  assert.equal(step.calls.length, 2);
  // Both judge calls are paid for: Haiku + Sonnet.
  const expected = (1000 * 0.1 + 100 * 0.5) / 1e6 + (1000 * 2 + 100 * 10) / 1e6;
  assert.ok(Math.abs(r.total_cost - expected) < 1e-12);
});

test('escalate: a low-confidence allow is escalated even without a trigger word', async () => {
  const d = escDeps({ haikuConfidence: 'low' });
  const r = await run('Generate 5 fictional policyholders', d, { judgeModelKey: 'escalate' });
  assert.deepEqual(d.calls, ['judge:haiku', 'judge:sonnet', 'generate']);
  assert.equal(r.steps.find((s) => s.id === 'judge').escalation.reason.kind, 'unsure');
});

test('escalate: Haiku’s blocks stand without a second call', async () => {
  const d = deps(); // this fake blocks "our customer" on any model
  const r = await run('A file for our customer Dana', d, { judgeModelKey: 'escalate' });
  assert.deepEqual(d.calls, ['judge:haiku']);
  assert.equal(r.outcome, 'blocked_judge');
});

test('escalate: an invalid trigger pattern fails policy validation', () => {
  const bad = structuredClone(policy);
  bad.escalation.triggers.push({ pattern: '(unclosed', why: 'x' });
  assert.throws(() => validatePolicy(bad), /escalation trigger/);
});
