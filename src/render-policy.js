// Renders the policy table (JSON) into the two deliverables the prompt asks
// for: a document (Markdown) and a table (CSV). Both are generated, so they can
// never drift from what the gate enforces. Run: npm run policy:render
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadPolicy, POLICY_PATH } from './policy.js';

export function renderMarkdown(policy) {
  const { meta } = policy;
  const banner = `> **${meta.marker}** · ${meta.company} does not exist. ${meta.disclaimer}`;
  const out = [];
  out.push(`# ${meta.marker}: ${meta.company} ${meta.title}`, '', banner, '');
  out.push(`Version ${meta.version} · Effective ${meta.effective}`, '');
  out.push('## Purpose', '');
  out.push(`Teams at ${meta.company} need realistic data to build and test systems. Real customer data is off-limits for that work. This policy says what employees may ask an AI model to generate, and what that generated data must look like. A compliance gate enforces it automatically before and after every request.`, '');

  for (const part of policy.parts) {
    out.push('---', '', banner, '', `## Part ${part.id}: ${part.title}`, '', part.intro, '');
    for (const r of policy.rules.filter((x) => x.part === part.id)) {
      out.push(`### ${r.id} · ${r.title}`, '', `**Rule.** ${r.rule}`, '');
      if (r.rationale) out.push(`**Why.** ${r.rationale}`, '');
      out.push(`**Would block:** "${r.blocked_example}"`, '');
      if (r.check) out.push(`**Enforced by code:** \`${r.check.type}\` check, plus Claude's judgment.`, '');
      else out.push('**Enforced by:** Claude\'s judgment against this rule.', '');
    }
  }

  out.push('---', '', banner, '', '## Policy table', '');
  out.push('| ID | Part | Title | Rule | Example of a blocked request |', '|---|---|---|---|---|');
  for (const r of policy.rules) {
    out.push(`| ${r.id} | ${r.part} | ${r.title} | ${r.rule.replace(/\|/g, '\\|')} | ${r.blocked_example.replace(/\|/g, '\\|')} |`);
  }
  out.push('', `*${meta.marker}. Generated from larkhaven-policy.json. Edit that file, not this one.*`, '');
  return out.join('\n');
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function renderCsv(policy) {
  const header = ['marker', 'id', 'part', 'applies_to', 'title', 'rule', 'blocked_example', 'check', 'regulations'];
  const rows = policy.rules.map((r) => [
    policy.meta.marker,
    r.id,
    r.part,
    r.applies_to,
    r.title,
    r.rule,
    r.blocked_example,
    r.check?.type ?? '',
    (r.regulations ?? []).map((g) => `${g.regime} ${g.cite}`).join('; '),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const policy = loadPolicy();
  const dir = path.dirname(POLICY_PATH);
  writeFileSync(path.join(dir, 'larkhaven-policy.md'), renderMarkdown(policy));
  writeFileSync(path.join(dir, 'larkhaven-policy.csv'), renderCsv(policy));
  console.log(`Rendered ${policy.rules.length} rules to larkhaven-policy.md and larkhaven-policy.csv`);
}
