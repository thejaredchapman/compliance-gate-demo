// Step 1 and 2 of the demo: draft the policy with both models, then adopt the
// one a human approved as the gate's rule table.
import { mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { draftPolicy, extractRules, MODELS, policyPrompt } from './claude.js';
import { applyIndustry, getIndustry, DEFAULT_INDUSTRY } from './industries.js';
import { callCost } from './cost.js';
import { loadPolicy, validatePolicy, POLICY_PATH } from './policy.js';
import { renderMarkdown, renderCsv } from './render-policy.js';

const DIR = path.dirname(POLICY_PATH);
const DRAFTS = path.join(DIR, 'drafts');
const ARCHIVE = path.join(DIR, 'archive');

export function loadPricing() {
  return JSON.parse(readFileSync(path.join(DIR, 'pricing.json'), 'utf8'));
}

// Insurance drafts keep the plain name (drafts/sonnet.md) because they're the
// ones that can be adopted; other industries get a prefix.
const draftBase = (industry, key) => (industry === DEFAULT_INDUSTRY ? key : `${industry}-${key}`);

export function listDrafts(industry = DEFAULT_INDUSTRY) {
  const out = {};
  for (const key of ['sonnet', 'opus']) {
    const md = path.join(DRAFTS, `${draftBase(industry, key)}.md`);
    const meta = path.join(DRAFTS, `${draftBase(industry, key)}.json`);
    if (existsSync(md)) out[key] = { text: readFileSync(md, 'utf8'), ...(existsSync(meta) ? JSON.parse(readFileSync(meta, 'utf8')) : {}) };
  }
  return out;
}

// Simulated drafts are returned but never written, so they can't be mistaken
// for (or adopted as) a real model's output.
export async function draftWith(keys, industry = DEFAULT_INDUSTRY) {
  mkdirSync(DRAFTS, { recursive: true });
  const pricing = loadPricing();
  const policy = applyIndustry(loadPolicy(), industry);
  const results = await Promise.all(
    keys.map(async (key) => {
      const d = await draftPolicy(key, policy);
      const meta = { key, industry, model: d.model, label: d.label, ms: d.ms, usage: d.usage, cost: callCost(pricing, d.model, d.usage), prompt: policyPrompt(getIndustry(industry)), simulated: !!d.simulated, created: new Date().toISOString() };
      if (!d.simulated) {
        writeFileSync(path.join(DRAFTS, `${draftBase(industry, key)}.md`), d.text);
        writeFileSync(path.join(DRAFTS, `${draftBase(industry, key)}.json`), JSON.stringify(meta, null, 2));
      }
      return [key, { text: d.text, ...meta }];
    }),
  );
  return Object.fromEntries(results);
}

export async function adoptDraft(key, extractorKey = 'sonnet') {
  const draftPath = path.join(DRAFTS, `${key}.md`);
  if (!existsSync(draftPath)) throw new Error(`No ${key} draft yet. Draft the policy first.`);
  const current = loadPolicy();
  const extracted = await extractRules(readFileSync(draftPath, 'utf8'), current, extractorKey);

  const warnings = [];
  const rules = extracted.map((r) => {
    const base = current.rules.find((c) => c.id === r.maps_to);
    if (!base) warnings.push(`${r.id} "${r.title}" has no matching rule: Claude's judgment only, no code check, no citations.`);
    return {
      id: r.id,
      part: r.part,
      applies_to: r.part === 'A' ? 'request' : 'response',
      title: r.title,
      rule: r.rule,
      blocked_example: r.blocked_example,
      rationale: r.rationale,
      check: base?.check ?? null,
      regulations: base?.regulations ?? [],
      inherited_from: base?.id ?? null,
    };
  });

  // identifiers_from points at rule IDs, which may have been renamed.
  const renamed = new Map(rules.filter((r) => r.inherited_from).map((r) => [r.inherited_from, r.id]));
  for (const r of rules) {
    if (r.check?.type === 'identifiers_from') {
      r.check = { ...r.check, rules: r.check.rules.map((id) => renamed.get(id)).filter(Boolean) };
    }
  }
  if (!rules.some((r) => r.check?.type === 'marker_present')) warnings.push('No rule maps to the FICTIONAL marker check, so outputs are not checked for the label.');

  const next = {
    ...current,
    meta: { ...current.meta, source: `Adopted from the ${MODELS[key].label} draft on ${new Date().toISOString().slice(0, 10)}`, adopted_from: key },
    rules,
  };
  validatePolicy(next);

  mkdirSync(ARCHIVE, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  copyFileSync(POLICY_PATH, path.join(ARCHIVE, `larkhaven-policy-${stamp}.json`));
  writeFileSync(POLICY_PATH, JSON.stringify(next, null, 2) + '\n');
  writeFileSync(path.join(DIR, 'larkhaven-policy.md'), renderMarkdown(next));
  writeFileSync(path.join(DIR, 'larkhaven-policy.csv'), renderCsv(next));
  return { rules: rules.length, warnings, archived: `policy/archive/larkhaven-policy-${stamp}.json` };
}
