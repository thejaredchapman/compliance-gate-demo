// Loads the policy table. This file is the gate's only source of rules:
// change the policy JSON and the gate changes with it, no code edits.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CHECKS } from './checks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const POLICY_PATH = process.env.POLICY_PATH || path.join(ROOT, 'policy', 'larkhaven-policy.json');

export function loadPolicy(file = POLICY_PATH) {
  const policy = JSON.parse(readFileSync(file, 'utf8'));
  validatePolicy(policy);
  return policy;
}

export function validatePolicy(policy) {
  const errors = [];
  if (!policy?.meta?.marker) errors.push('meta.marker is required (e.g. "FICTIONAL")');
  if (!Array.isArray(policy?.rules) || policy.rules.length === 0) errors.push('rules must be a non-empty array');
  const ids = new Set();
  for (const r of policy?.rules ?? []) {
    for (const f of ['id', 'part', 'applies_to', 'title', 'rule', 'blocked_example']) {
      if (!r[f]) errors.push(`${r.id ?? '(rule)'}: missing ${f}`);
    }
    if (ids.has(r.id)) errors.push(`${r.id}: duplicate id`);
    ids.add(r.id);
    if (!['request', 'response'].includes(r.applies_to)) errors.push(`${r.id}: applies_to must be request or response`);
    if (r.check && !CHECKS[r.check.type]) errors.push(`${r.id}: unknown check type "${r.check.type}"`);
  }
  for (const r of policy?.rules ?? []) {
    if (r.check?.type === 'identifiers_from') {
      for (const ref of r.check.rules ?? []) if (!ids.has(ref)) errors.push(`${r.id}: references unknown rule ${ref}`);
    }
  }
  for (const t of policy?.escalation?.triggers ?? []) {
    try { new RegExp(t.pattern, 'i'); } catch (e) { errors.push(`escalation trigger "${t.pattern}" is not a valid pattern: ${e.message}`); }
  }
  if (errors.length) throw new Error(`Invalid policy:\n- ${errors.join('\n- ')}`);
  return policy;
}

export const rulesFor = (policy, appliesTo) => policy.rules.filter((r) => r.applies_to === appliesTo);
export const ruleById = (policy, id) => policy.rules.find((r) => r.id === id);
