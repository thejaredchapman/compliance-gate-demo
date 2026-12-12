// Builds the front page (public/landing.html) from site/landing.template.html.
// Every example on the page comes from running the real gate in simulation
// mode, so the page can't drift from what the demo does. Run: npm run landing
import { readFileSync, writeFileSync } from 'node:fs';

process.env.OFFLINE = '1';
process.env.SIM_DELAY = '0';
const { judgeRequest, generateData, MODELS } = await import('../src/claude.js');
const { INDUSTRIES, applyIndustry } = await import('../src/industries.js');
const { runPipeline } = await import('../src/gate.js');
const { loadPolicy } = await import('../src/policy.js');
const { DEFAULT_ESTIMATES } = await import('../src/cost.js');
const { MODEL_ROLES } = await import('../src/model-roles.js');

const root = new URL('..', import.meta.url);
const pricing = JSON.parse(readFileSync(new URL('policy/pricing.json', root)));
const base = loadPolicy();
const deps = { judgeRequest, generateData };
const GROUPS = { allowed: 'Allowed', judge: 'Blocked by judgment', explain: 'Blocked, with explanation', code: 'Blocked by code', tricky: 'Tricky' };

const industries = [];
for (const ind of Object.values(INDUSTRIES)) {
  const policy = applyIndustry(base, ind.id);
  const samples = [];
  for (const smp of ind.samples) {
    const runs = {};
    for (const judge of ['haiku', 'sonnet', 'opus', 'escalate']) {
      const r = await runPipeline({ request: smp.text, modelKey: 'sonnet', judgeModelKey: judge, policy, pricing, deps, lens: ind.regime, simulateLeak: !!smp.leak });
      const violations = r.steps.flatMap((s) => (s.violations ?? []).map((v) => ({ id: v.rule_id, ev: v.evidence, src: v.source })));
      const firstRule = policy.rules.find((x) => x.id === violations[0]?.id);
      const cite = firstRule?.regulations?.find((g) => g.regime === ind.regime) ?? firstRule?.regulations?.[0];
      const data = r.shown_to_user?.mode === 'data' ? r.shown_to_user.text.split('\n').filter((l) => l.startsWith('|') && !/^\|\s*-/.test(l)).slice(0, 4) : null;
      runs[judge] = {
        outcome: r.outcome,
        steps: r.steps.filter((s) => s.id !== 'leak').map((s) => s.status),
        leak: !!smp.leak,
        rules: [...new Set(violations.map((v) => v.id))].map((id) => ({ id, title: policy.rules.find((x) => x.id === id)?.title ?? id, src: violations.find((v) => v.id === id).src })),
        evidence: [...new Set(violations.map((v) => v.ev))].slice(0, 3),
        cite: cite ? `${cite.regime} ${cite.cite}: ${cite.why}` : firstRule?.rationale ?? '',
        rewrite: r.safer_rewrite ?? '',
        judgeMs: r.calls.filter((c) => /judge/i.test(c.purpose)).reduce((n, c) => n + c.ms, 0),
        escalated: r.steps.find((s) => s.id === 'judge')?.escalation?.escalated ? r.steps.find((s) => s.id === 'judge').escalation.reason.text : null,
        cost: r.total_cost,
        calls: r.calls.length,
        data,
      };
    }
    samples.push({ group: GROUPS[smp.group], label: smp.label.replace(/ \((Haiku misses it|watch hook 2)\)$/, ''), text: smp.text, runs });
  }
  industries.push({ id: ind.id, label: ind.label, regime: ind.regime, company: ind.company, blurb: ind.blurb, samples });
}

const regimes = Object.fromEntries(Object.entries(base.regimes).map(([k, v]) => [k, { name: v.name, say: v.say, protects: v.protects, where: v.where }]));
const models = Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, { label: m.label, price: pricing.per_million[m.id], ...MODEL_ROLES[k] }]));
models.escalate = { label: 'Haiku first, escalate to Sonnet', short: 'Haiku → Sonnet' };
const judgeEstimate = DEFAULT_ESTIMATES.judge;
const payload = { industries, regimes, models, judgeEstimate, pricedAsOf: pricing.as_of, pricingSource: pricing.source };

const json = JSON.stringify(payload).replace(/</g, '\\u003c');
const template = readFileSync(new URL('site/landing.template.html', root), 'utf8');
if (!template.includes('/*__DATA__*/null')) throw new Error('Template is missing the /*__DATA__*/null marker');
writeFileSync(new URL('public/landing.html', root), template.replace('/*__DATA__*/null', json));
console.log(`Built public/landing.html: ${industries.length} industries, ${industries.reduce((s, i) => s + i.samples.length, 0)} samples x 4 judge settings, ${(json.length / 1024).toFixed(0)} KB of data`);
