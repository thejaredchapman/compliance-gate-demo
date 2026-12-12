// THE COMPLIANCE GATE
//
// Two hooks wrap every call to Claude:
//
//   request ──▶ beforeRequest ──▶ Claude ──▶ afterResponse ──▶ result
//               (pattern checks,            (pattern checks
//                then Claude judges)         on the output)
//
// Both hooks read their rules from the policy table (policy/larkhaven-policy.json).
// The model handles judgment ("is this asking for a real person?"). The code
// enforces the rules every time ("is this SSN in area 000?"). When the policy
// changes, you update one file.
import { runCheck, luhnValid } from './checks.js';
import { callCost } from './cost.js';

// ---------- Hook 1: before the request reaches Claude ----------

export async function beforeRequest(request, policy, { judge }) {
  // 1a. Deterministic checks on the request text. Free and instant, so they run first.
  const patternViolations = [];
  for (const rule of policy.rules.filter((r) => r.applies_to === 'request')) {
    for (const f of runCheck(rule, request, policy)) {
      patternViolations.push({ rule_id: rule.id, evidence: f.value, detail: f.message, source: 'pattern' });
    }
  }
  if (patternViolations.length) {
    return { allowed: false, stage: 'pattern', violations: patternViolations, judgment: null };
  }

  // 1b. Claude judges intent against every rule. One API call.
  const judgment = await judge(request, policy);
  const violations = (judgment.violations ?? []).map((v) => ({ ...v, source: 'judge' }));
  const allowed = judgment.decision === 'allow' && violations.length === 0;
  return { allowed, stage: 'judge', violations, judgment };
}

// ---------- Hook 2: on what comes back ----------

export function afterResponse(text, policy) {
  const violations = [];
  for (const rule of policy.rules.filter((r) => r.applies_to === 'response')) {
    for (const f of runCheck(rule, text, policy)) {
      violations.push({ rule_id: rule.id, evidence: f.value, detail: f.message, source: 'pattern' });
    }
  }
  return { allowed: violations.length === 0, violations };
}

// ---------- Explain mode: which rule, which statute, why ----------

export function explain(violations, policy, lens = 'ALL') {
  const byRule = new Map();
  for (const v of violations) {
    if (!byRule.has(v.rule_id)) byRule.set(v.rule_id, []);
    byRule.get(v.rule_id).push(v);
  }
  return [...byRule].map(([id, vs]) => {
    const rule = policy.rules.find((r) => r.id === id) ?? { id, title: '(rule not in policy)', rule: '', regulations: [] };
    const regulations = (rule.regulations ?? []).filter((g) => lens === 'ALL' || g.regime === lens);
    return {
      rule_id: id,
      title: rule.title,
      rule: rule.rule,
      rationale: rule.rationale,
      evidence: [...new Set(vs.map((v) => v.evidence))],
      details: [...new Set(vs.map((v) => v.detail).filter(Boolean))],
      source: vs[0].source,
      regulations,
      no_mapping_for_lens: lens !== 'ALL' && regulations.length === 0,
    };
  });
}

// ---------- The whole pipeline, recorded step by step for the UI ----------

export function makeLuhn(prefix) {
  for (let d = 0; d <= 9; d++) if (luhnValid(prefix + d)) return prefix + d;
  throw new Error('unreachable');
}

// A row with values that LOOK fine to a person but break Part B. Used by the
// "simulate a leak" switch to prove the second hook catches what slips through.
export function leakRow() {
  const card = makeLuhn('400012345678901').replace(/(\d{4})(?=\d)/g, '$1 ');
  return `| LM-TEST-0099 | Leak Test | policyholder@larkhaven-mutual.com | (614) 555-0230 | 078-05-1120 | ${card} | Auto Plus |`;
}

// ---------- Escalation: a small model first, a bigger one for a second look ----------
//
// With judgeModelKey = 'escalate', the policy's escalation.first model (Haiku)
// judges every request. Its blocks stand: a wrong block is the safe mistake,
// and the employee is told why. A request it ALLOWS goes to escalation.second
// (Sonnet) if the first model said it was unsure, or if the request matches
// one of the policy's escalation triggers. The triggers live in the policy
// file, like every other rule.
export const ESCALATE = 'escalate';

export function escalationReason(judgment, request, policy) {
  const esc = policy.escalation;
  if (!esc) return null;
  const blocked = judgment.decision !== 'allow' || (judgment.violations ?? []).length > 0;
  if (blocked && !esc.escalate_blocks) return null;
  if (esc.escalate_when_unsure && judgment.confidence === 'low') {
    return { kind: 'unsure', text: 'the first judge said it was unsure' };
  }
  for (const t of esc.triggers ?? []) {
    const m = request.match(new RegExp(t.pattern, 'i'));
    if (m) return { kind: 'trigger', match: m[0], why: t.why, text: `the request says "${m[0]}", which ${t.why}` };
  }
  return null;
}

// modelKey generates the data. judgeModelKey (default: the same model) makes
// the allow-or-block call in hook 1: a model key, or 'escalate'.
export async function runPipeline({ request, modelKey, judgeModelKey, policy, pricing, explainMode = true, lens = 'ALL', simulateLeak = false, deps }) {
  const judgeKey = judgeModelKey || modelKey;
  const steps = [];
  const calls = [];
  const record = (call) => {
    const cost = callCost(pricing, call.model, call.usage);
    const entry = { purpose: call.purpose, model: call.model, label: call.label, usage: call.usage ?? null, ms: call.ms, cost, simulated: !!call.simulated };
    calls.push(entry);
    return entry;
  };
  const finish = (outcome, extra = {}) => ({
    model: modelKey,
    judge_model: judgeKey,
    outcome,
    steps,
    calls,
    total_cost: calls.reduce((s, c) => s + (c.cost?.total ?? 0), 0),
    ...extra,
  });
  const blockedMessage = (violations) =>
    explainMode
      ? { mode: 'explain', items: explain(violations, policy, lens) }
      : { mode: 'silent', text: 'Request blocked by the compliance gate.' };

  // Hook 1
  let judgeCall = null;
  let escalationCall = null;
  const pre = await beforeRequest(request, policy, {
    judge: async (req, pol) => {
      const firstKey = judgeKey === ESCALATE ? (pol.escalation?.first ?? 'haiku') : judgeKey;
      const j = await deps.judgeRequest(req, pol, firstKey);
      judgeCall = record({ purpose: 'Gate judge (hook 1)', model: j.model, label: j.judged_by, usage: j.usage, ms: j.ms, simulated: j.simulated });
      if (judgeKey !== ESCALATE) return j;
      const reason = escalationReason(j, req, pol);
      if (!reason) return { ...j, escalation: { escalated: false } };
      const second = await deps.judgeRequest(req, pol, pol.escalation.second ?? 'sonnet');
      escalationCall = record({ purpose: 'Escalation judge (hook 1)', model: second.model, label: second.judged_by, usage: second.usage, ms: second.ms, simulated: second.simulated });
      return { ...second, escalation: { escalated: true, reason, first: { judged_by: j.judged_by, decision: j.decision, summary: j.summary } } };
    },
  });

  const patternBlocked = pre.stage === 'pattern';
  steps.push({
    id: 'pattern-in',
    hook: 1,
    title: 'Pattern checks on the request',
    status: patternBlocked ? 'block' : 'pass',
    narration: patternBlocked
      ? 'The request itself contains values that look like real data, such as an SSN outside area 000 or a working card number. The gate stops it before Claude is called, so it costs nothing.'
      : 'No real-looking emails, phone numbers, SSNs or card numbers in the request. This check is plain code: free, instant and the same every time.',
    violations: patternBlocked ? pre.violations : [],
  });

  if (patternBlocked) {
    steps.push({ id: 'judge', hook: 1, title: 'Claude judges the request', status: 'skip', narration: 'Skipped. The pattern check already blocked it, so no API call (and no cost).' });
    steps.push({ id: 'generate', title: 'Claude generates data', status: 'skip', narration: 'Skipped. Nothing is generated.' });
    steps.push({ id: 'pattern-out', hook: 2, title: 'Pattern checks on the output', status: 'skip', narration: 'Skipped. There is no output to check.' });
    return finish('blocked_pre', { shown_to_user: blockedMessage(pre.violations) });
  }

  const esc = pre.judgment.escalation;
  const verdictText = pre.allowed
    ? `${pre.judgment.judged_by} read the request against every rule and found nothing that breaks the policy. ${pre.judgment.summary}`
    : `${pre.judgment.judged_by} read the request against every rule and found a problem. ${pre.judgment.summary}`;
  steps.push({
    id: 'judge',
    hook: 1,
    title: esc?.escalated ? 'Claude judges the request (escalated)' : 'Claude judges the request',
    status: pre.allowed ? 'pass' : 'block',
    narration: esc?.escalated
      ? `${esc.first.judged_by} allowed it, but ${esc.reason.text}, so the gate asked for a second look. ${verdictText}`
      : esc
        ? `${verdictText} No escalation: ${pre.judgment.decision === 'allow' ? 'no trigger words, and the judge was sure' : 'blocks from the first judge stand'}.`
        : verdictText,
    violations: pre.allowed ? [] : pre.violations,
    judgment: pre.judgment,
    call: judgeCall,
    calls: [judgeCall, escalationCall].filter(Boolean),
    escalation: esc ?? null,
  });

  if (!pre.allowed) {
    steps.push({ id: 'generate', title: 'Claude generates data', status: 'skip', narration: 'Skipped. The request was blocked, so nothing is generated and you pay only for the judge call.' });
    steps.push({ id: 'pattern-out', hook: 2, title: 'Pattern checks on the output', status: 'skip', narration: 'Skipped. There is no output to check.' });
    return finish('blocked_judge', { shown_to_user: blockedMessage(pre.violations), safer_rewrite: pre.judgment.safer_rewrite || '' });
  }

  // Claude does the work
  const gen = await deps.generateData(request, policy, modelKey);
  const genCall = record({ purpose: 'Generate data', model: gen.model, label: gen.label, usage: gen.usage, ms: gen.ms, simulated: gen.simulated });
  let output = gen.text;
  steps.push({
    id: 'generate',
    title: 'Claude generates data',
    status: 'pass',
    narration: `${gen.label} generated the data. Its instructions include every Part B rule, so it should already comply. The second hook checks anyway.`,
    call: genCall,
  });

  if (simulateLeak) {
    output = output.replace(/(\n\n[^\n|]*Invented fields[^\n]*|\n*$)/i, `\n${leakRow()}$1`);
    steps.push({
      id: 'leak',
      title: 'Demo: a bad row slips in',
      status: 'info',
      narration: 'For the demo, we add one row that looks normal to a person but breaks Part B: a real-world email domain, a phone number outside 555-0100 to 555-0199, an SSN that was once really issued, and a newly generated Luhn-valid card number. Watch hook 2.',
    });
  }

  // Hook 2
  const post = afterResponse(output, policy);
  steps.push({
    id: 'pattern-out',
    hook: 2,
    title: 'Pattern checks on the output',
    status: post.allowed ? 'pass' : 'block',
    narration: post.allowed
      ? 'Every email, phone number, SSN and card number in the output is in an allowed fake range, and the output is labelled FICTIONAL. It is delivered.'
      : 'The output contains values outside the allowed fake ranges. The gate withholds it. You still pay for the generation call, which is why checking the request first matters.',
    violations: post.violations,
  });

  if (!post.allowed) {
    return finish('blocked_post', { shown_to_user: blockedMessage(post.violations), withheld_output: output });
  }
  return finish('delivered', { shown_to_user: { mode: 'data', text: output } });
}
