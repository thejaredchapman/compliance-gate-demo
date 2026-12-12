// A small HTTP server: the UI in public/, plus a JSON API. No framework, so
// everything the demo does is visible in this one file and gate.js.
import http from 'node:http';
import { readFile, appendFile, mkdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { loadPolicy, POLICY_PATH } from './policy.js';
import { runPipeline } from './gate.js';
import { judgeRequest, generateData, MODELS, OFFLINE, policyPrompt } from './claude.js';
import { applyIndustry, getIndustry, industryList, INDUSTRIES } from './industries.js';
import { MODEL_ROLES } from './model-roles.js';
import { listDrafts, draftWith, adoptDraft, loadPricing } from './policy-author.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 5180);
const LOG_PATH = path.join(ROOT, 'logs', 'gate-log.jsonl');
const SEED_PATH = path.join(ROOT, 'policy', 'seed', 'larkhaven-policy.json');
const log = []; // in-memory copy for the UI; the JSONL file is the durable audit trail

const STATIC = {
  '/': ['public/landing.html', 'text/html'], // front page (generated: npm run landing)
  '/demo': ['public/index.html', 'text/html'],
  '/app.js': ['public/app.js', 'text/javascript'],
  '/styles.css': ['public/styles.css', 'text/css'],
  // Shared with the browser so the pattern sandbox runs the exact same code as the gate.
  '/lib/checks.js': ['src/checks.js', 'text/javascript'],
  '/lib/cost.js': ['src/cost.js', 'text/javascript'],
};
const SOURCES = { gate: 'src/gate.js', checks: 'src/checks.js', claude: 'src/claude.js', simulator: 'src/simulator.js', industries: 'src/industries.js', policy: 'policy/larkhaven-policy.json' };

const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 200_000) throw Object.assign(new Error('Request too large'), { status: 413 });
  }
  return raw ? JSON.parse(raw) : {};
}

const industryOf = (v) => (INDUSTRIES[v] ? v : 'insurance');
// The gate's policy for one industry: the policy file, re-skinned.
const policyFor = (industry) => applyIndustry(loadPolicy(), industryOf(industry));

function policyWithout(policy, disabled = []) {
  if (!disabled.length) return policy;
  return { ...policy, rules: policy.rules.filter((r) => !disabled.includes(r.id)) };
}

const routes = {
  'GET /api/config': async () => ({
    simulated: OFFLINE,
    models: MODELS,
    model_roles: MODEL_ROLES,
    pricing: loadPricing(),
    industries: industryList().map((i) => ({ ...i, policy_prompt: policyPrompt(getIndustry(i.id)) })),
  }),

  'GET /api/policy': async (_, url) => ({ policy: policyFor(url.searchParams.get('industry')) }),

  'GET /api/policy/drafts': async (_, url) => {
    const drafts = listDrafts(industryOf(url.searchParams.get('industry')));
    for (const d of Object.values(drafts)) d.html = marked.parse(d.text);
    return { drafts };
  },

  'POST /api/policy/draft': async (body) => {
    const keys = (body.models ?? ['sonnet', 'opus']).filter((k) => ['sonnet', 'opus'].includes(k));
    const drafts = await draftWith(keys, industryOf(body.industry));
    for (const d of Object.values(drafts)) d.html = marked.parse(d.text);
    return { drafts };
  },

  'POST /api/policy/adopt': async (body) => adoptDraft(body.model, body.extractor ?? 'sonnet'),

  'POST /api/policy/restore-seed': async () => {
    await copyFile(SEED_PATH, POLICY_PATH);
    return { restored: true };
  },

  'POST /api/run': async (body) => {
    const request = String(body.request ?? '').trim();
    if (!request) throw Object.assign(new Error('Type a request first.'), { status: 400 });
    const keys = (body.models?.length ? body.models : ['sonnet']).filter((k) => MODELS[k]);
    const industry = industryOf(body.industry);
    const policy = policyWithout(policyFor(industry), body.disabled_rules ?? []);
    const pricing = loadPricing();
    const judgeModelKey = MODELS[body.judge_model] || body.judge_model === 'escalate' ? body.judge_model : undefined; // undefined = same as generator
    const t0 = Date.now();
    const runs = await Promise.all(
      keys.map((modelKey) =>
        runPipeline({
          request,
          modelKey,
          judgeModelKey,
          policy,
          pricing,
          explainMode: body.explain !== false,
          lens: body.lens ?? 'ALL',
          simulateLeak: !!body.simulate_leak,
          deps: { judgeRequest, generateData },
        }).catch((err) => ({ model: modelKey, outcome: 'error', error: err.message, steps: [], calls: [], total_cost: 0 })),
      ),
    );
    const entry = {
      at: new Date().toISOString(),
      industry,
      request,
      explain: body.explain !== false,
      lens: body.lens ?? 'ALL',
      simulate_leak: !!body.simulate_leak,
      disabled_rules: body.disabled_rules ?? [],
      simulated: OFFLINE,
      ms: Date.now() - t0,
      runs: runs.map((r) => ({
        model: r.model,
        judge_model: r.judge_model ?? judgeModelKey ?? r.model,
        outcome: r.outcome,
        rules: [...new Set(r.steps.flatMap((s) => (s.violations ?? []).map((v) => v.rule_id)))],
        calls: r.calls.map((c) => ({ purpose: c.purpose, model: c.model, usage: c.usage, cost: c.cost?.total ?? null, ms: c.ms })),
        total_cost: r.total_cost,
      })),
    };
    log.unshift(entry);
    await mkdir(path.dirname(LOG_PATH), { recursive: true });
    await appendFile(LOG_PATH, JSON.stringify(entry) + '\n');
    return { runs, log_entry: entry };
  },

  'GET /api/log': async () => ({ log }),
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.method === 'GET' && STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      return send(res, 200, await readFile(path.join(ROOT, file), 'utf8'), type);
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/source/')) {
      const file = SOURCES[url.pathname.slice('/api/source/'.length)];
      if (!file) return send(res, 404, { error: 'Unknown source' });
      return send(res, 200, { file, text: await readFile(path.join(ROOT, file), 'utf8') });
    }
    const handler = routes[`${req.method} ${url.pathname}`];
    if (!handler) return send(res, 404, { error: 'Not found' });
    const body = req.method === 'POST' ? await readJson(req) : undefined;
    return send(res, 200, await handler(body, url));
  } catch (err) {
    console.error(err);
    return send(res, err.status ?? 500, { error: err.message });
  }
});

if (!existsSync(SEED_PATH)) console.warn('Seed policy missing at policy/seed/. "Restore seed" will fail.');
// Localhost only: the API can rewrite the policy file and spend API credit.
server.listen(PORT, process.env.HOST || '127.0.0.1', () => {
  console.log(`Compliance gate demo: http://localhost:${PORT}`);
  console.log(OFFLINE ? 'SIMULATION mode: no ANTHROPIC_API_KEY (or OFFLINE=1). Claude\'s responses are simulated and labelled as such.' : `Live mode: ${Object.values(MODELS).map((m) => m.id).join(', ')}`);
});
