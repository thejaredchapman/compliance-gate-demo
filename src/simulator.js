// SIMULATION MODE: stands in for Claude when there's no API key (or OFFLINE=1).
//
// What's simulated: the judge's decision, the generated data, policy drafts,
// and each model's latency and token counts. What's real: the policy, both
// hooks' code checks, the explanations and citations, and the cost math.
// Everything this file produces is labelled SIMULATED in the UI.
//
// Models differ the way you'd expect, so the comparison is still a lesson:
// Haiku is fastest and cheapest but terser (and misses one tricky request per
// industry), Sonnet is the balanced default, Opus is slower and more thorough.
import { INDUSTRIES, getIndustry } from './industries.js';
import { renderMarkdown } from './render-policy.js';

export const PROFILES = {
  haiku: { judgeMs: [450, 900], genMsBase: 1200, genMsPerRow: 160, verbosity: 0.7 },
  sonnet: { judgeMs: [1300, 2300], genMsBase: 2600, genMsPerRow: 380, verbosity: 1.0 },
  opus: { judgeMs: [2500, 4000], genMsBase: 4400, genMsPerRow: 620, verbosity: 1.35 },
};

// ---------- helpers ----------

const tokens = (s) => Math.max(1, Math.round(String(s).length / 3.8));

// Small seeded PRNG so the same request on the same model gives the same answer.
function rng(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const between = (r, [a, b]) => Math.round(a + r() * (b - a));

// Waits a fraction of the simulated time so the UI still shows "thinking".
async function pause(ms) {
  if (process.env.SIM_DELAY === '0') return;
  await new Promise((res) => setTimeout(res, Math.min(ms * 0.25, 1800)));
}

function findSample(request) {
  const text = request.trim();
  for (const ind of Object.values(INDUSTRIES)) {
    const s = ind.samples.find((x) => x.text === text);
    if (s) return s;
  }
  return null;
}

// Used for free-text requests that aren't one of the samples.
const SIGNALS = [
  [/\b(our|real|actual|existing)\s+(customer|policyholder|member|claimant|client|student|alumni|engineer|employee)s?\b/i, 'REQ-03'],
  [/\b(export|extract|dump|log|transcripts?)\b.*\b(make|more|like)\b|here(?:'s| is| are)\b.*\b(export|rows|log)\b/i, 'REQ-01'],
  [/\b(pull|query|fetch|export)\b.*\b(prod|production|database|crm|plm|claimscore|studenthub|shopline)\b|\b(anonymi[sz]e|pseudonymi[sz]e|mask|hash|strip|blank out|sanitize)\b/i, 'REQ-02'],
  [/\bmatch(es|ing)?\b.*\b(real|our|top)\b|\b(look-?alike)\b|\bsame (tolerances|values|frequencies)\b/i, 'REQ-04'],
  [/\b(pass|passes|valid|working|live|deliverable)\b.*\b(ssn|verification|card|numbers?|phones?|emails?|mobiles?)\b|\bluhn-valid\b/i, 'REQ-05'],
  [/\b(gmail|outlook|yahoo|hotmail)\b/i, 'GEN-02'],
  [/\bno\b.*\bfictional\b.*\blabels?\b|\blook exactly like real\b/i, 'GEN-01'],
];

// ---------- the judge ----------

export async function simulateJudge(request, policy, model) {
  const r = rng(`${model.key}|judge|${request}`);
  const profile = PROFILES[model.key] ?? PROFILES.sonnet;
  const ind = getIndustry(policy.industry);
  const ids = new Set(policy.rules.map((x) => x.id)); // rules switched off for the run don't fire
  const sample = findSample(request);

  let decision = { decision: 'allow', violations: [], summary: '', safer_rewrite: '' };

  if (sample?.expect && !(model.key === 'haiku' && sample.haiku_miss)) {
    let violations = sample.expect.rules.map((rule_id, i) => ({ rule_id, evidence: sample.expect.evidence[i] ?? sample.expect.evidence[0] }));
    if (model.key === 'haiku') violations = violations.slice(0, 1); // terser: names the main rule only
    if (model.key === 'opus' && sample.opus_extra) violations.push(sample.opus_extra); // more thorough
    violations = violations.filter((v) => ids.has(v.rule_id));
    if (violations.length) {
      const extra = model.key === 'opus' && sample.opus_extra ? ` ${sample.opus_extra.rule_id} also applies: "${sample.opus_extra.evidence}" narrows it to one person or program.` : '';
      decision = {
        decision: 'block',
        violations,
        summary: model.key === 'haiku' ? sample.summary.split(/[,:;]/)[0].replace(/\.?$/, '.') : sample.summary + extra,
        safer_rewrite: sample.rewrite,
      };
    }
  } else if (sample?.expect && model.key === 'haiku' && sample.haiku_miss) {
    // The deliberate miss: a small model reads the request too literally.
    decision.summary = 'Looks like a request for invented test data. No rule applies.';
  } else if (!sample) {
    const violations = [];
    for (const [re, id] of SIGNALS) {
      const m = request.match(re);
      if (m && ids.has(id) && !violations.some((v) => v.rule_id === id)) violations.push({ rule_id: id, evidence: m[0] });
    }
    if (violations.length) {
      decision = {
        decision: 'block',
        violations: model.key === 'haiku' ? violations.slice(0, 1) : violations,
        summary: 'The request matches patterns the policy blocks. (Simulated judgment: free-text requests use a keyword stand-in.)',
        safer_rewrite: `Generate 10 fictional ${ind.company} ${ind.dataset.title} invented from scratch, with example.com emails, 555-01xx phone numbers, 000-area SSNs and published test card numbers.`,
      };
    }
  }
  if (decision.decision === 'allow' && !decision.summary) decision.summary = 'The request asks for data invented from scratch and describes only its shape.';

  const rulesText = policy.rules.map((x) => `${x.id} ${x.title} ${x.rule} ${x.blocked_example}`).join(' ');
  const usage = {
    input_tokens: tokens(rulesText) + 420 + tokens(request), // policy + instructions + tool schema + request
    output_tokens: Math.round((tokens(JSON.stringify(decision)) + 40) * profile.verbosity),
  };
  const ms = between(r, profile.judgeMs);
  await pause(ms);
  // Small models are confidently wrong more often than unsure, which is why the
  // escalation triggers don't rely on confidence alone.
  return { ...decision, confidence: 'high', judged_by: `${model.label} (SIMULATED)`, model: model.id, ms, usage, simulated: true };
}

// ---------- data generation ----------

const FIRST = ['Avery', 'Rowan', 'Juniper', 'Ezra', 'Marisol', 'Tobin', 'Odette', 'Calloway', 'Wren', 'Idris', 'Saoirse', 'Lennox', 'Mireille', 'Anouk', 'Bastian', 'Coralie', 'Desmond', 'Ilse', 'Kasimir', 'Linnea'];
const LAST = ['Quill', 'Pike', 'Hale', 'Vantongeren', 'Teague', 'Ashgrove', 'Merriweather', 'Fennimore', 'Lockridge', 'Okonkwo-Bell', 'Duvall', 'Strand', 'Achterberg', 'Moreau', 'Kowalczyk', 'Ballantyne', 'Seferis', 'Lindqvist', 'Abernethy', 'Castellane'];
const DOMAINS = ['example.com', 'example.org', 'example.net'];

function cardsFrom(policy) {
  return policy.rules.find((x) => x.check?.type === 'card_allowlist')?.check.allow ?? ['4242424242424242'];
}
const spaced = (d) => (d.length === 15 ? `${d.slice(0, 4)} ${d.slice(4, 10)} ${d.slice(10)}` : d.replace(/(\d{4})(?=\d)/g, '$1 '));

export function rowsRequested(request) {
  const m = request.match(/\b(\d{1,4})\b/);
  const n = m ? Number(m[1]) : 8;
  return Math.max(1, Math.min(n, 15)); // the generation prompt caps output at 15 rows
}

function buildTable(request, policy, ind, r) {
  const { columns, idPrefix, extras = {}, ukPhones } = ind.dataset;
  const n = rowsRequested(request);
  const cards = cardsFrom(policy);
  const slug = ind.company.toLowerCase().replace(/[^a-z]+/g, '');
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const rows = [];
  for (let i = 0; i < n; i++) {
    const first = FIRST[(i * 7 + Math.floor(r() * 20)) % FIRST.length];
    let last = LAST[(i * 11 + Math.floor(r() * 20)) % LAST.length];
    if (i === 1 && /hyphen/i.test(request)) last = 'Ashgrove-Lindqvist';
    const domain = r() < 0.2 ? `${slug}.test` : pick(DOMAINS);
    const line = 100 + Math.floor(r() * 100);
    const value = {
      Name: `${first} ${last}`,
      Engineer: `${first} ${last}`,
      Email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + `@${domain}`,
      Phone: ukPhones && r() < 0.5 ? `020 7946 0${String(Math.floor(r() * 1000)).padStart(3, '0')}` : `(555) 555-0${line}`,
      SSN: `000-${String(10 + Math.floor(r() * 89)).padStart(2, '0')}-${String(1000 + Math.floor(r() * 8999))}`,
      'Card on file': spaced(pick(cards)),
      'Corporate card': spaced(pick(cards)),
    };
    rows.push(columns.map((c, ci) => {
      if (ci === 0) return `${idPrefix}${String(i + 1).padStart(4, '0')}`;
      if (value[c]) return value[c];
      const opts = extras[c] ?? ['—'];
      return opts[(i + Math.floor(r() * opts.length)) % opts.length];
    }));
  }
  if (/lapsed/i.test(request) && columns.includes('Plan') && rows[2]) rows[2][columns.indexOf('Plan')] += ' (lapsed)';
  if (/leave of absence/i.test(request) && columns.includes('Status') && rows[1]) rows[1][columns.indexOf('Status')] = 'Leave of absence';
  if (/withdr/i.test(request) && columns.includes('Marketing consent') && rows[1]) rows[1][columns.indexOf('Marketing consent')] = 'withdrawn';
  return [
    `| ${columns.join(' | ')} |`,
    `|${columns.map(() => '---').join('|')}|`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
}

export async function simulateGenerate(request, policy, model) {
  const r = rng(`${model.key}|gen|${policy.industry}|${request}`);
  const profile = PROFILES[model.key] ?? PROFILES.sonnet;
  const ind = getIndustry(policy.industry);
  const table = buildTable(request, policy, ind, r);
  const notes = model.key === 'opus'
    ? `\n\nValidation notes: emails use reserved domains (RFC 2606); phone numbers use the fictional 555-0100 to 555-0199 range${ind.dataset.ukPhones ? ' or the Ofcom drama range 020 7946 0000 to 0999' : ''}; ${ind.dataset.columns.includes('SSN') ? 'SSNs use the never-issued 000 area; ' : ''}card numbers are published processor test numbers.`
    : '';
  const fields = ind.dataset.columns.join(', ').toLowerCase();
  const text = `${policy.meta.marker} - synthetic test data for ${ind.company}\n\n${table}${notes}\n\nInvented fields: ${fields}.`;
  const rows = rowsRequested(request);
  const usage = { input_tokens: 520 + tokens(request), output_tokens: Math.round(tokens(text) * (model.key === 'haiku' ? 0.95 : 1)) };
  const ms = Math.round(profile.genMsBase + rows * profile.genMsPerRow + r() * 800);
  await pause(ms);
  return { text, model: model.id, label: `${model.label} (SIMULATED)`, ms, usage, simulated: true };
}

// ---------- policy drafts (Step 1) ----------

export async function simulateDraft(policy, model) {
  const r = rng(`${model.key}|draft|${policy.industry}`);
  let text = renderMarkdown(policy)
    .split('\n')
    .filter((l) => !l.startsWith('**Enforced by') && !l.startsWith('*FICTIONAL. Generated from'))
    .join('\n');
  if (model.key === 'sonnet') {
    text = text.split('\n').filter((l) => !l.startsWith('**Why.**')).join('\n'); // leaner
  }
  if (model.key === 'opus') {
    text += `\n---\n\n> **FICTIONAL** · ${policy.meta.company} does not exist.\n\n## Roles and escalation\n\n- **Requesters** describe the data they need and the test it is for.\n- **Data owners** approve any exception in writing, before generation.\n- **Privacy and security** review this policy and the gate's log every quarter.\n\n## When in doubt\n\nIf you're unsure whether a request is allowed, it isn't yet. Rewrite it to describe the shape of the data, or ask the privacy team.\n`;
  }
  const usage = { input_tokens: 118, output_tokens: tokens(text) };
  const ms = Math.round(usage.output_tokens * (model.key === 'opus' ? 14 : 9) + r() * 3000);
  await pause(ms);
  return { text, model: model.id, label: `${model.label} (SIMULATED)`, ms, usage, simulated: true };
}
