// Compliance Gate Demo: front end. Plain ES modules, no build step.
// /lib/checks.js and /lib/cost.js are the SAME files the server uses.
import { runCheck } from '/lib/checks.js';
import { callCost, usd, DEFAULT_ESTIMATES, generateEstimate, cachedJudgeUsage } from '/lib/cost.js';

// ---------------------------------------------------------------- helpers

// The DOM's append/replaceChildren turn null into the text "null". Views here
// use `cond ? node : null` everywhere, so drop empty values and flatten arrays.
for (const name of ['append', 'replaceChildren']) {
  const native = Element.prototype[name];
  Element.prototype[name] = function (...kids) {
    return native.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false));
  };
}

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k === 'value') el.value = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = (sel) => document.querySelector(sel);
const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

// Wraps every occurrence of the given strings in <mark>.
function highlight(text, needles) {
  const list = [...new Set(needles.filter((n) => n && n.length > 2 && !n.startsWith('(')))].sort((a, b) => b.length - a.length);
  if (!list.length) return [text];
  const esc = list.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${esc.join('|')})`, 'g');
  return text.split(re).map((part, i) => (i % 2 ? h('mark', null, part) : part));
}

// Renders Markdown pipe tables as real tables and everything else as text.
function renderDataText(text, flagged = []) {
  const out = h('div');
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length) {
    if (lines[i].trim().startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++]);
      const cells = rows
        .filter((r) => !/^\|\s*:?-{2,}/.test(r.trim()))
        .map((r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      const [head, ...body] = cells;
      out.append(
        h('div', { class: 'data-table' },
          h('table', null,
            h('thead', null, h('tr', null, head.map((c) => h('th', null, c)))),
            h('tbody', null, body.map((r) => h('tr', null, r.map((c) => h('td', null, highlight(c, flagged)))))),
          ),
        ),
      );
    } else {
      const para = [];
      while (i < lines.length && !lines[i].trim().startsWith('|')) para.push(lines[i++]);
      const t = para.join('\n').trim();
      if (t) out.append(h('p', { style: 'white-space:pre-wrap' }, highlight(t, flagged)));
    }
  }
  return out;
}

// ---------------------------------------------------------------- state

const state = {
  config: null,
  policy: null,
  drafts: {},
  log: [],
  lens: 'ALL',
  disabled: new Set(),
  reviewed: new Set(),
  chapter: 'why',
  industry: localStorage.getItem('industry') || 'insurance',
  test: { request: '', models: ['sonnet'], judge: 'haiku', explain: true, leak: false, stepMode: false, running: false, result: null },
};

// ---------------------------------------------------------------- sample requests

const GROUP_TITLES = {
  allowed: 'Allowed: the gate lets these through',
  judge: 'Blocked by Claude (hook 1, judgment)',
  explain: 'Explain mode: which rule, which statute, why',
  code: 'Blocked by code (hook 1, free: no API call)',
  tricky: 'Tricky: where models differ',
};
const industry = () => state.config.industries.find((i) => i.id === state.industry) ?? state.config.industries[0];

function sampleGroups() {
  const groups = [];
  for (const smp of industry().samples) {
    let g = groups.find((x) => x.key === smp.group);
    if (!g) groups.push((g = { key: smp.group, group: GROUP_TITLES[smp.group], items: [] }));
    g.items.push({ ...smp, explain: smp.group === 'explain' });
  }
  return groups;
}

// ---------------------------------------------------------------- presenter script (from the recording sheet)

const SCRIPT = {
  why: [
    ['say', "Hi, I'm Jared Chapman, and I'm an engineer who teaches. Today I'll show you a demo you could run for a customer in a regulated industry."],
    ['say', "Claude creates dummy data, so you can test something that would normally need sensitive information, and a compliance gate sits in front of it, so nobody can ask for something the policy doesn't allow."],
    ['say', 'Every regulated industry has the same problem: teams need realistic data to test with, and the real data is off-limits.'],
    ['do', 'Click each card as you name it: HIPAA (HIP-uh), FERPA (FUR-puh), ITAR (EYE-tar), GDPR.'],
    ['say', "People forget the rules on a busy day. A compliance gate doesn't. It doesn't replace the human in the loop; it catches what the human misses."],
    ['say', "I'm not a lawyer, so treat this as a starting point, not legal advice."],
  ],
  policy: [
    ['say', "First, let's create a policy from scratch."],
    ['do', 'Show the prompt. Click "Draft with both".'],
    ['say', "I'm doing this in real time with Claude Sonnet 5.5, and I'm running the same prompt on Claude Opus 5.5 so we can compare. Your results may vary depending on the model you use and how detailed your prompt is."],
    ['do', 'When both return, point at the comparison table: time, tokens, cost, and which topics each covered.'],
  ],
  review: [
    ['do', 'Open the Document tab, then the Table tab.'],
    ['say', "Now let's look at the document, because you want to make sure it's what you need before you go any further. Always be the human in the loop."],
    ['do', 'Tick the review checklist. Expand one rule and switch the lens to show its citations.'],
    ['say', "If this LGTM, looks good to me, let's use it to build the compliance gate."],
  ],
  build: [
    ['say', "I've built a simple interface on the Claude API, running Claude Sonnet 5.5. Then I added the compliance gate as a hook that reads its rules straight from the policy."],
    ['do', 'Click each box in the diagram. Then paste a fake and a real-looking SSN into the sandbox.'],
  ],
  test: [
    ['say', "Let's test it two ways."],
    ['do', 'Click "Recreate a real customer". Turn explain mode OFF. Run.'],
    ['say', 'First, a request that breaks the policy. The gate stops it, and nothing gets generated.'],
    ['do', 'Turn explain mode ON. Click "Real-looking emails and phones". Run.'],
    ['say', "Second, the gate set to explain itself. Instead of a response, it tells you which statute the request violates and why. That's the version I'd use, because a gate that only says no doesn't teach anyone anything."],
    ['do', 'Click "10 auto policyholders". Run.'],
    ['say', "And when the request is fine, it goes through, and here's the dummy data it creates."],
  ],
  hood: [
    ['say', "Here's what's happening under the hood. The gate sits in two places: before a request ever reaches Claude, and on what comes back."],
    ['say', 'The gate is a hook around each API call, and it reads its rules from the policy table we just reviewed. The model handles judgment, like noticing that a request wants real customer data. The code enforces the rules, every time. So when the policy changes, you update one file.'],
  ],
  cost: [
    ['do', 'In "Pick the right model for the job", click "Use as judge" on Sonnet 5.5, then back on Haiku 5.5. Watch the monthly number.'],
    ['say', 'Pick the right model for the job. The judge makes one small yes-or-no decision, so Claude Haiku 5.5 does it for a fraction of what Sonnet costs. Sonnet earns its price writing the data. Just check the cheaper model makes the same calls before you switch.'],
    ['say', "Here's what each call costs. Notice the cheapest block is the one that never reaches Claude, and the most expensive is the one that's generated and then withheld. That's why we check the request first."],
  ],
  log: [
    ['say', 'Every decision is logged, with the rule, the model and the cost. That audit trail is what your compliance team will ask for first.'],
    ['say', "If you're doing this at a company, talk to your security, privacy and compliance teams first. A gate like this is a starting point, not a sign-off."],
  ],
};

// ---------------------------------------------------------------- chapters

const CHAPTERS = [
  { id: 'why', title: 'Why it matters', sub: 'The problem and the four regimes', render: renderWhy },
  { id: 'policy', title: 'Create the policy', sub: 'Sonnet 5.5 vs Opus 5.5', render: renderPolicy },
  { id: 'review', title: 'Review it', sub: 'Human in the loop', render: renderReview },
  { id: 'build', title: 'Build the gate', sub: 'Two hooks + a sandbox', render: renderBuild },
  { id: 'test', title: 'Test it', sub: 'Blocked, explained, allowed', render: renderTest },
  { id: 'hood', title: 'Under the hood', sub: 'The actual code', render: renderHood },
  { id: 'cost', title: 'Cost explorer', sub: 'Every call, in dollars', render: renderCost },
  { id: 'log', title: 'Gate log', sub: 'The audit trail', render: renderLog },
];

function go(id) {
  state.chapter = id;
  location.hash = id;
  renderNav();
  renderScript();
  const view = $('#view');
  view.replaceChildren();
  CHAPTERS.find((c) => c.id === id).render(view);
  window.scrollTo({ top: 0 });
}

function renderNav() {
  $('#nav').replaceChildren(
    ...CHAPTERS.map((c, i) =>
      h('button', { onclick: () => go(c.id), 'aria-current': state.chapter === c.id ? 'page' : null },
        h('span', { class: 'num' }, i + 1),
        h('span', null, c.title, h('span', { class: 'sub' }, c.sub)),
      ),
    ),
  );
}

function renderScript() {
  const el = $('#script');
  el.hidden = !$('#presenter').checked;
  const lines = SCRIPT[state.chapter] ?? [];
  el.replaceChildren(
    h('h4', null, 'PRESENTER SCRIPT · plain text is what you say, italics are what you do'),
    lines.map(([kind, text]) => h('p', { class: kind === 'do' ? 'stage' : '' }, text)),
  );
}

function nextButton(id, label) {
  return h('div', { class: 'row', style: 'margin-top:1.5rem' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => go(id) }, label, ' →'));
}

// ---------------------------------------------------------------- 1. Why it matters

function renderWhy(view) {
  const regimes = state.policy.regimes;
  const saves = {
    HIPAA: 'Test a claims portal without a single real member record.',
    FERPA: 'Test a student information system without real student files.',
    ITAR: 'Test an engineering workflow without controlled technical data.',
    GDPR: 'Test a CRM migration without EU customers’ personal data.',
  };
  view.append(
    h('h1', null, 'How do you test with sensitive data without using sensitive data?'),
    h('p', { class: 'lede' }, 'Every regulated industry has the same problem: teams need realistic data to test with, and the real data is off-limits. Claude can generate convincing fake data. A compliance gate makes sure nobody asks for, or gets back, anything the policy forbids.'),

    h('div', { class: 'grid two', style: 'margin:1.4rem 0' },
      h('div', { class: 'panel' },
        h('h3', null, 'Without a gate'),
        h('p', null, 'Someone in a hurry pastes last month’s claims export into a chat and asks for "500 more like these". Real data has now left the system it was approved for. Nobody meant any harm.'),
      ),
      h('div', { class: 'panel' },
        h('h3', null, 'With a gate'),
        h('p', null, 'The same request is stopped before it reaches the model. The person is told which rule it breaks, why, and how to ask in a way that’s allowed. Every decision is logged.'),
      ),
    ),

    h('h2', null, 'Four regimes, one pattern'),
    h('p', { class: 'muted' }, `Click a card to flip it. The demo company, ${industry().company}, is ${industry().sector}, so ${industry().regime} is its home regime (outlined). Use the regulation lens (top right) to see every rule through your audience\u2019s regime.`),
    h('div', { class: 'grid four' },
      Object.entries(regimes).map(([key, r]) => {
        const card = h('div', { class: 'panel regime', style: key === industry().regime ? 'border:2px solid var(--accent)' : null, role: 'button', tabindex: 0, 'aria-label': `${key}: click for details` },
          h('div', { class: 'front' },
            h('div', { class: 'acr' }, key),
            h('div', { class: 'say' }, `say “${r.say}”`),
            h('p', { style: 'margin-top:.6rem' }, r.protects),
          ),
          h('div', { class: 'back' },
            h('div', { class: 'acr' }, key),
            h('p', { class: 'small' }, h('b', null, r.name)),
            h('p', { class: 'small' }, 'Where: ', h('code', null, r.where)),
            h('p', { class: 'small' }, h('b', null, 'Synthetic data lets you: '), saves[key]),
            h('button', { class: 'btn small', onclick: (e) => { e.stopPropagation(); $('#lens').value = key; setLens(key); go('review'); } }, `See the policy through ${key} →`),
          ),
        );
        const flip = () => card.classList.toggle('flipped');
        card.addEventListener('click', flip);
        card.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), flip()));
        return card;
      }),
    ),

    h('h2', null, 'Pick your audience\u2019s industry'),
    h('p', { class: 'muted' }, 'The same gate, re-skinned: each industry has its own fictional company, rule wording, sample requests and test data. The rules\u2019 structure and the code checks stay identical. That\u2019s the point.'),
    h('div', { class: 'grid four' },
      state.config.industries.map((ind) => h('div', { class: 'panel', style: ind.id === state.industry ? 'border:2px solid var(--accent)' : null },
        h('div', { class: 'row' }, h('b', null, ind.label), h('span', { class: 'spacer' }), h('span', { class: 'pill code' }, ind.regime)),
        h('p', { class: 'small', style: 'margin:.4rem 0' }, h('b', null, ind.company), ' (fictional). ', ind.blurb),
        ind.id === state.industry ? h('span', { class: 'pill pass' }, 'SELECTED') : h('button', { class: 'btn', onclick: () => setIndustry(ind.id) }, 'Use this industry'),
      )),
    ),
    h('h2', null, 'Four ideas to take away'),
    h('div', { class: 'grid four' },
      h('div', { class: 'panel' }, h('h3', null, '1. The policy is the source of truth'), h('p', null, 'The gate reads its rules from one file, the policy table you reviewed. Change the policy and the gate changes with it.')),
      h('div', { class: 'panel' }, h('h3', null, '2. Code enforces, the model judges'), h('p', null, 'Plain code checks formats every time, for free. Claude handles judgment, like spotting a request for a real person.')),
      h('div', { class: 'panel' }, h('h3', null, '3. Check both directions'), h('p', null, 'Hook 1 checks the request before Claude sees it. Hook 2 checks what comes back before a person sees it.')),
      h('div', { class: 'panel' }, h('h3', null, '4. Explain, don’t just say no'), h('p', null, 'A gate that names the rule, the statute and a safer rewrite teaches people. One that only says no gets worked around.')),
    ),
    h('div', { class: 'callout warn' }, h('b', null, 'Not legal advice. '), 'People forget the rules on a busy day; a compliance gate doesn’t. It doesn’t replace the human in the loop. It catches what the human misses. Treat this as a starting point and involve your security, privacy and compliance teams.'),
    nextButton('policy', 'Step 1: Create the policy'),
  );
}

// ---------------------------------------------------------------- 2. Create the policy

const COVERAGE = [
  ['Real customer data', /real (customer|policyholder|member|client)|customer data|production/i],
  ['Recreating real people', /real (people|person|individual)|identifiable|recreat/i],
  ['Emails', /e-?mail/i],
  ['Phone numbers', /phone/i],
  ['SSNs', /social security|\bssn/i],
  ['Card numbers', /card number|credit card|payment card|\bpan\b/i],
  ['Marked FICTIONAL', /FICTIONAL/],
  ['Has a table', /^\s*\|.*\|\s*$/m],
];

function draftStats(text) {
  const ids = new Set(text.match(/\b[A-Z]{1,5}-\d{1,3}\b/g) ?? []);
  return {
    words: text.split(/\s+/).filter(Boolean).length,
    rules: ids.size,
    fictional: (text.match(/FICTIONAL/g) ?? []).length,
    coverage: COVERAGE.map(([name, re]) => [name, re.test(text)]),
  };
}

function renderPolicy(view) {
  const { config } = state;
  const status = h('div');
  const drafts = h('div');

  const draft = async (models) => {
    status.replaceChildren(h('span', { class: 'spinner' }), ` Drafting with ${models.map((m) => config.models[m].label).join(' and ')}. This usually takes 20 to 60 seconds…`);
    try {
      const res = await api('/api/policy/draft', { models, industry: state.industry });
      Object.assign(state.drafts, res.drafts);
      status.replaceChildren();
      paint();
    } catch (e) {
      status.replaceChildren(h('span', { class: 'error' }, e.message));
    }
  };

  const paint = () => {
    const keys = Object.keys(state.drafts);
    if (!keys.length) {
      drafts.replaceChildren(h('div', { class: 'panel muted' }, 'No drafts yet. Until you draft and adopt one, the gate uses the seed policy shipped with the demo (open "Review it" to see it).'));
      return;
    }
    const stats = Object.fromEntries(keys.map((k) => [k, draftStats(state.drafts[k].text)]));
    drafts.replaceChildren(
      h('h2', null, 'Compare the answers'),
      h('div', { class: 'panel' },
        h('table', null,
          h('thead', null, h('tr', null, h('th', null, ''), keys.map((k) => h('th', null, state.drafts[k].label)))),
          h('tbody', null,
            h('tr', null, h('td', null, 'Time'), keys.map((k) => h('td', { class: 'num' }, `${(state.drafts[k].ms / 1000).toFixed(1)} s`))),
            h('tr', null, h('td', null, 'Input / output tokens'), keys.map((k) => h('td', { class: 'num' }, `${fmt(state.drafts[k].usage?.input_tokens)} / ${fmt(state.drafts[k].usage?.output_tokens)}`))),
            h('tr', null, h('td', null, 'Cost of this call'), keys.map((k) => h('td', { class: 'num' }, usd(state.drafts[k].cost?.total)))),
            h('tr', null, h('td', null, 'Words'), keys.map((k) => h('td', { class: 'num' }, fmt(stats[k].words)))),
            h('tr', null, h('td', null, 'Rule IDs found'), keys.map((k) => h('td', { class: 'num' }, stats[k].rules))),
            h('tr', null, h('td', null, '"FICTIONAL" marks'), keys.map((k) => h('td', { class: 'num' }, stats[k].fictional))),
            COVERAGE.map(([name], i) => h('tr', null, h('td', null, `Covers: ${name}`), keys.map((k) => h('td', { class: 'num' }, stats[k].coverage[i][1] ? h('span', { class: 'pill pass' }, 'yes') : h('span', { class: 'pill block' }, 'no'))))),
          ),
        ),
        h('p', { class: 'small muted', style: 'margin-top:.6rem' }, 'Coverage is a quick keyword check, not a quality score. Read both drafts. That’s the human in the loop.'),
      ),
      h('div', { class: `grid ${keys.length > 1 ? 'two' : ''}` },
        keys.map((k) => {
          const d = state.drafts[k];
          const canAdopt = !d.simulated && state.industry === 'insurance';
          const adoptBtn = h('button', { class: 'btn', disabled: !canAdopt, title: canAdopt ? null : d.simulated ? 'Simulated drafts can\u2019t be adopted' : 'Only the insurance policy file can be replaced; other industries re-skin it' }, `Adopt ${d.label}\u2019s policy`);
          const adoptMsg = h('div', { class: 'small' });
          let armed = false;
          adoptBtn.addEventListener('click', async () => {
            if (!armed) { armed = true; adoptBtn.textContent = 'Click again to replace the gate’s rules'; return; }
            adoptBtn.disabled = true;
            adoptMsg.replaceChildren(h('span', { class: 'spinner' }), ' Extracting the rule table…');
            try {
              const r = await api('/api/policy/adopt', { model: k });
              await loadPolicy();
              adoptMsg.replaceChildren(
                h('p', null, h('span', { class: 'pill pass' }, 'ADOPTED'), ` ${r.rules} rules are now the gate’s policy. The previous version was saved to ${r.archived}.`),
                r.warnings.length ? h('ul', null, r.warnings.map((w) => h('li', null, w))) : null,
              );
            } catch (e) {
              adoptMsg.replaceChildren(h('span', { class: 'error' }, e.message));
              adoptBtn.disabled = false;
            }
          });
          return h('div', { class: 'panel' },
            h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, d.label), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `${(d.ms / 1000).toFixed(1)} s · ${usd(d.cost?.total)}`)),
            h('iframe', { class: 'draft', sandbox: '', title: `${d.label} draft`, srcdoc: `<style>body{font:14px/1.5 -apple-system,sans-serif;padding:1rem;color:#1d2327}table{border-collapse:collapse;font-size:12px}td,th{border:1px solid #ddd;padding:4px 6px;vertical-align:top}</style>${d.html}` }),
            h('div', { class: 'row', style: 'margin-top:.6rem' }, adoptBtn),
            adoptMsg,
          );
        }),
      ),
    );
  };

  const simulated = config.simulated;
  view.append(
    h('h1', null, 'Step 1: Create the policy'),
    h('p', { class: 'lede' }, 'We start from nothing: one prompt, run on two models, so you can see how much the model choice matters for a policy document.'),
    h('div', { class: 'panel' },
      h('h3', null, 'The prompt'),
      h('textarea', { rows: 6, readOnly: true, value: industry().policy_prompt }),
      h('div', { class: 'row', style: 'margin-top:.7rem' },
        h('button', { class: 'btn primary', onclick: () => draft(['sonnet', 'opus']) }, 'Draft with both'),
        h('button', { class: 'btn', onclick: () => draft(['sonnet']) }, `Only ${config.models.sonnet.label}`),
        h('button', { class: 'btn', onclick: () => draft(['opus']) }, `Only ${config.models.opus.label}`),
        h('span', { class: 'small muted' }, `Estimated cost: about ${usd(estimateCost('draft_policy', 'sonnet'))} on Sonnet, ${usd(estimateCost('draft_policy', 'opus'))} on Opus.`),
      ),
      simulated ? h('div', { class: 'callout warn' }, h('b', null, 'SIMULATED. '), 'No API key, so each draft is built from the current policy in that model\u2019s typical style: Sonnet leaner, Opus with extra sections. Time, tokens and cost are simulated from the draft\u2019s length. Nothing is saved. Set ANTHROPIC_API_KEY to draft live.') : null,
      status,
    ),
    h('div', { class: 'callout' }, h('b', null, 'What happens when you adopt a draft: '), 'Claude extracts the rule table from the document you chose. Each new rule inherits the code check and legal citations of the closest existing rule, so citations are never invented by the model. The old policy is archived. Nothing changes until you click twice.'),
    drafts,
    nextButton('review', 'Step 2: Review it'),
  );
  paint();
}

// ---------------------------------------------------------------- 3. Review it

const REVIEW_ITEMS = [
  'Every page says FICTIONAL',
  'Part A covers what employees may ask for',
  'Part B covers what generated data must look like',
  'Using real customer data is forbidden',
  'Recreating real people is forbidden',
  'Emails, phone numbers, SSNs and card numbers each have a fake-value rule',
  'Every rule has an ID, a title, plain language and a blocked example',
  'The blocked examples are things someone might really type',
];

function renderReview(view) {
  const { policy } = state;
  const body = h('div');
  const tabs = ['Document', 'Table', 'Checklist'];
  let current = 'Document';
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  const paintTabs = () => {
    tabBar.replaceChildren(...tabs.map((t) => h('button', { role: 'tab', 'aria-selected': String(t === current), onclick: () => { current = t; paintTabs(); paint(); } }, t)));
  };
  const paint = () => {
    body.replaceChildren(current === 'Document' ? policyDocument() : current === 'Table' ? policyTable() : reviewChecklist());
  };
  paintTabs();
  paint();
  view.append(
    h('h1', null, 'Step 2: Review it'),
    h('p', { class: 'lede' }, 'Before you build anything on this policy, read it. Always be the human in the loop. The document and the table are both generated from the same file the gate reads, so they can’t drift apart.'),
    h('div', { class: 'row small muted', style: 'margin-bottom:.8rem' },
      'Source: ', h('code', null, 'policy/larkhaven-policy.json'), ` · ${policy.meta.source}`,
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn', onclick: async () => { await api('/api/policy/restore-seed', {}); await loadPolicy(); go('review'); } }, 'Restore seed policy'),
    ),
    tabBar,
    body,
    nextButton('build', 'Step 3: Build the gate'),
  );
}

function policyDocument() {
  const { policy, lens } = state;
  const { meta } = policy;
  const page = (n, ...children) =>
    h('div', { class: 'doc' },
      h('div', { class: 'doc-banner' }, h('span', null, `${meta.marker} · ${meta.company}`), h('span', null, `Page ${n}`)),
      children,
    );
  const pages = [
    page(1,
      h('h1', null, `${meta.company} ${meta.title}`),
      h('p', { class: 'muted' }, `Version ${meta.version} · Effective ${meta.effective}`),
      h('p', null, h('b', null, `${meta.marker}. `), meta.disclaimer),
      h('h3', null, 'Purpose'),
      h('p', null, `Teams at ${meta.company} need realistic data to build and test systems. Real customer data is off-limits for that work. This policy says what employees may ask an AI model to generate, and what that generated data must look like. A compliance gate enforces it automatically, before and after every request.`),
    ),
    ...policy.parts.map((part, i) =>
      page(i + 2,
        h('h2', { style: 'margin-top:0' }, `Part ${part.id}: ${part.title}`),
        h('p', null, part.intro),
        policy.rules.filter((r) => r.part === part.id).map((r) =>
          h('div', { class: 'rule' },
            h('h4', null, `${r.id} · ${r.title} `, r.check ? h('span', { class: 'pill code' }, 'CODE + JUDGMENT') : h('span', { class: 'pill judge' }, 'JUDGMENT')),
            h('p', null, r.rule),
            r.rationale ? h('p', { class: 'small muted' }, h('b', null, 'Why: '), r.rationale) : null,
            h('p', { class: 'small' }, h('b', null, 'Would block: '), `“${r.blocked_example}”`),
            regulationList(r, lens),
          ),
        ),
      ),
    ),
  ];
  return h('div', null, pages);
}

function regulationList(rule, lens) {
  const regs = (rule.regulations ?? []).filter((g) => lens === 'ALL' || g.regime === lens);
  if (!regs.length) return h('p', { class: 'small muted' }, lens === 'ALL' ? 'No statute mapping: this is a house rule.' : `No direct ${lens} mapping for this rule.`);
  return h('ul', { class: 'small' }, regs.map((g) => h('li', null, h('b', null, `${g.regime} ${g.cite}: `), g.why)));
}

function policyTable() {
  const { policy } = state;
  const filter = h('input', { type: 'text', placeholder: 'Filter rules…', style: 'width:260px' });
  const part = h('select', null, h('option', { value: '' }, 'Both parts'), policy.parts.map((p) => h('option', { value: p.id }, `Part ${p.id}: ${p.title}`)));
  const tbody = h('tbody');
  const open = new Set();
  const paint = () => {
    const q = filter.value.toLowerCase();
    tbody.replaceChildren();
    for (const r of policy.rules) {
      if (part.value && r.part !== part.value) continue;
      if (q && !JSON.stringify(r).toLowerCase().includes(q)) continue;
      const off = state.disabled.has(r.id);
      const regs = (r.regulations ?? []).filter((g) => state.lens === 'ALL' || g.regime === state.lens);
      tbody.append(
        h('tr', { class: off ? 'disabled' : '' },
          h('td', null, h('input', { type: 'checkbox', checked: !off, title: 'Turn this rule off for your test runs (the file is not changed)', onchange: (e) => { e.target.checked ? state.disabled.delete(r.id) : state.disabled.add(r.id); paint(); } })),
          h('td', null, h('b', null, r.id)),
          h('td', null, r.part),
          h('td', null, r.title),
          h('td', null, r.rule),
          h('td', null, `“${r.blocked_example}”`, h('br'), h('button', { class: 'chip', style: 'margin-top:.3rem', onclick: () => { state.test.request = r.blocked_example; go('test'); } }, 'Try it →')),
          h('td', null, r.check ? h('span', { class: 'pill code' }, r.check.type) : h('span', { class: 'pill judge' }, 'judgment')),
          h('td', null, h('button', { class: 'chip', onclick: () => { open.has(r.id) ? open.delete(r.id) : open.add(r.id); paint(); } }, `${regs.length} cite${regs.length === 1 ? '' : 's'} ${open.has(r.id) ? '▴' : '▾'}`)),
        ),
      );
      if (open.has(r.id)) {
        tbody.append(h('tr', { class: 'expand' }, h('td', { colspan: 8 },
          r.rationale ? h('p', null, h('b', null, 'Why: '), r.rationale) : null,
          regulationList(r, state.lens),
          r.check ? h('p', { class: 'small' }, h('b', null, 'Code check parameters (from the policy file): '), h('code', null, JSON.stringify(r.check))) : null,
        )));
      }
    }
  };
  filter.addEventListener('input', paint);
  part.addEventListener('change', paint);
  paint();
  return h('div', null,
    h('div', { class: 'row', style: 'margin-bottom:.7rem' }, filter, part, h('span', { class: 'spacer' }),
      state.disabled.size ? h('span', { class: 'pill info' }, `${state.disabled.size} rule(s) off for test runs`) : null),
    h('p', { class: 'small muted' }, 'Untick a rule to see what the gate does without it (only for your test runs; the policy file is not changed). "Try it" sends the rule’s own blocked example to the test console.'),
    h('div', { class: 'panel', style: 'padding:0;overflow:auto' },
      h('table', null, h('thead', null, h('tr', null, ['On', 'ID', 'Part', 'Title', 'Rule', 'Example of a blocked request', 'Enforced by', 'Citations'].map((t) => h('th', null, t)))), tbody)),
  );
}

function reviewChecklist() {
  const done = h('div');
  const paintDone = () => done.replaceChildren(
    state.reviewed.size === REVIEW_ITEMS.length
      ? h('div', { class: 'callout' }, h('b', null, 'LGTM: looks good to me. '), 'The policy is reviewed. Now we can build the gate on it.', h('div', { style: 'margin-top:.5rem' }, h('button', { class: 'btn primary', onclick: () => go('build') }, 'Build the gate →')))
      : h('p', { class: 'muted small' }, `${state.reviewed.size} of ${REVIEW_ITEMS.length} checked.`),
  );
  paintDone();
  return h('div', { class: 'panel checklist' },
    h('h3', null, 'Human-in-the-loop review'),
    REVIEW_ITEMS.map((item) => h('label', null,
      h('input', { type: 'checkbox', checked: state.reviewed.has(item), onchange: (e) => { e.target.checked ? state.reviewed.add(item) : state.reviewed.delete(item); paintDone(); } }),
      item)),
    done,
  );
}

// ---------------------------------------------------------------- 4. Build the gate

const NODES = [
  { id: 'request', hook: '', label: 'Request', what: 'An employee types what they need. Nothing has been sent anywhere yet.' },
  { id: 'pattern-in', hook: 'HOOK 1 · CODE', label: 'Pattern checks', what: 'Plain code scans the request for values that look real: SSNs outside area 000, Luhn-valid cards that aren’t test numbers, non-reserved emails, phones outside 555-0100 to 0199. If anything matches, the request stops here: no API call, no cost.' },
  { id: 'judge', hook: 'HOOK 1 · CLAUDE', label: 'Claude judges', what: 'Claude reads the request against every rule in the policy and returns a structured decision: allow or block, which rule IDs, the evidence, and a safer rewrite. One API call, forced to answer in a fixed format. By default this is Claude Haiku 5.5: a small yes-or-no decision doesn’t need a big model.' },
  { id: 'generate', hook: 'CLAUDE', label: 'Claude generates', what: 'Only allowed requests get here. The generation prompt includes every Part B rule, so Claude is told exactly what fake values look like.' },
  { id: 'pattern-out', hook: 'HOOK 2 · CODE', label: 'Output checks', what: 'The same code checks run on what came back, plus the FICTIONAL label. If anything slipped through, the output is withheld. Models are good at rules; code is certain.' },
  { id: 'result', hook: '', label: 'Result', what: 'The person sees the data, or a block. In explain mode, the block names the rule, the statute and why, plus a rewrite they can use.' },
];

function renderBuild(view) {
  const detail = h('div', { class: 'panel narration' }, h('p', { class: 'muted' }, 'Click any box to see what it does.'));
  const pipe = h('div', { class: 'pipeline' },
    NODES.map((n) => h('div', { class: 'node', tabindex: 0, onclick: () => detail.replaceChildren(h('div', { class: 'title' }, n.label), h('p', null, n.what)) },
      h('div', { class: 'hook' }, n.hook || ' '), h('div', { class: 'label' }, n.label))),
  );
  const code = h('pre', { class: 'source' }, 'Loading…');
  api('/api/source/gate').then(({ text }) => {
    const start = text.indexOf('// ---------- Hook 1');
    const end = text.indexOf('// ---------- Explain mode');
    code.replaceChildren(codeLines(text.slice(start, end)));
  });
  view.append(
    h('h1', null, 'Step 3: Build the interface and the gate'),
    h('p', { class: 'lede' }, `A small web interface calls the Claude API, running ${state.config.models.sonnet.label}. The compliance gate is two hooks around that call. Both read their rules straight from the policy file.`),
    pipe,
    detail,
    h('h2', null, 'The two hooks, in full'),
    h('p', { class: 'muted' }, 'This is the real code from src/gate.js, not a simplification. Notice there are no rules in it: it loops over whatever the policy says.'),
    code,
    h('h2', null, 'Pattern sandbox: try the code checks yourself'),
    h('p', { class: 'muted' }, 'These run in your browser using the exact same file as the server (src/checks.js), with the parameters from the policy. Type or paste anything.'),
    sandbox(),
    nextButton('test', 'Step 4: Test it'),
  );
}

function codeLines(text, highlightComments = true) {
  return text.split('\n').map((line, i) => {
    const isComment = highlightComments && /^\s*\/\//.test(line);
    return h('span', { class: isComment ? 'cm' : '' }, h('span', { class: 'ln' }, i + 1), line, '\n');
  });
}

function sandbox() {
  const presets = [
    ['Fake (passes)', 'FICTIONAL\nAvery Quill, avery.quill@example.com, (555) 555-0142, SSN 000-14-2290, card 4242 4242 4242 4242'],
    ['Real-looking (fails)', 'Avery Quill, avery.quill@gmail.com, (614) 202-7781, SSN 078-05-1120, card 4000 1234 5678 9010'],
    ['Edge cases', 'FICTIONAL\nx@larkhaven.test, 555-0199, 555-0200, 900-12-3456, 4111-1111-1111-1111, 378282246310005'],
  ];
  const input = h('textarea', { rows: 4, value: presets[1][1] });
  const asWhat = h('select', null, h('option', { value: 'response' }, 'Check as OUTPUT (hook 2)'), h('option', { value: 'request' }, 'Check as REQUEST (hook 1)'));
  const out = h('div', { class: 'sandbox-out' });
  const mirror = h('div', { class: 'sandbox-text' });
  const paint = () => {
    const text = input.value;
    const rules = state.policy.rules.filter((r) => r.check && r.applies_to === asWhat.value);
    const allFindings = [];
    out.replaceChildren(
      rules.map((r) => {
        const f = runCheck(r, text, state.policy);
        allFindings.push(...f);
        return h('div', { class: 'check' },
          f.length ? h('span', { class: 'pill block' }, 'FAIL') : h('span', { class: 'pill pass' }, 'PASS'),
          h('div', null, h('b', null, `${r.id} ${r.title}`), h('span', { class: 'small muted' }, ` · ${r.check.type}`),
            f.map((x) => h('div', { class: 'small' }, h('span', { class: 'evidence' }, x.value), ` ${x.message}`))),
        );
      }),
      rules.length ? null : h('p', { class: 'muted' }, 'No code checks for this direction in the current policy.'),
    );
    mirror.replaceChildren(...highlight(text, allFindings.map((f) => f.value)));
  };
  input.addEventListener('input', paint);
  asWhat.addEventListener('change', paint);
  setTimeout(paint);
  return h('div', { class: 'grid two' },
    h('div', { class: 'panel' },
      h('div', { class: 'row', style: 'margin-bottom:.5rem' }, presets.map(([label, text]) => h('button', { class: 'chip', onclick: () => { input.value = text; paint(); } }, label))),
      input,
      h('div', { class: 'row', style: 'margin-top:.5rem' }, asWhat),
      h('h4', { class: 'small muted', style: 'margin-top:.8rem' }, 'FLAGGED VALUES'),
      mirror,
    ),
    h('div', { class: 'panel' }, h('h3', null, 'Results by rule'), out),
  );
}

// ---------------------------------------------------------------- 5. Test it

function renderTest(view) {
  const t = state.test;
  const { config } = state;
  const box = h('textarea', { rows: 4, placeholder: 'Ask for synthetic data… or pick an example below.', value: t.request, oninput: (e) => (t.request = e.target.value) });
  const results = h('div');

  const modelChoice = h('div', { class: 'row' },
    [['sonnet', config.models.sonnet.label], ['opus', config.models.opus.label], ['both', 'Compare both']].map(([k, label]) =>
      h('label', { class: 'switch' }, h('input', { type: 'radio', name: 'model', checked: (k === 'both' ? t.models.length === 2 : t.models.length === 1 && t.models[0] === k), onchange: () => (t.models = k === 'both' ? ['sonnet', 'opus'] : [k]) }), label)),
  );
  const judgeSel = h('select', { title: 'The model that makes the allow-or-block call in hook 1', onchange: (e) => (t.judge = e.target.value) },
    [['haiku', `${config.models.haiku.label} (small, fast, cheap)`], ['escalate', `${ESCALATE_LABEL} when unsure`], ['same', 'Same as the generator'], ['sonnet', config.models.sonnet.label], ['opus', config.models.opus.label]]
      .map(([k, label]) => h('option', { value: k, selected: t.judge === k }, label)));
  const explainBox = h('input', { type: 'checkbox', checked: t.explain, onchange: (e) => (t.explain = e.target.checked) });
  const leakBox = h('input', { type: 'checkbox', checked: t.leak, onchange: (e) => (t.leak = e.target.checked) });
  const stepBox = h('input', { type: 'checkbox', checked: t.stepMode, onchange: (e) => (t.stepMode = e.target.checked) });
  const runBtn = h('button', { class: 'btn primary', onclick: () => run() }, 'Run through the gate');

  const run = async () => {
    if (!t.request.trim() || t.running) return;
    t.running = true;
    runBtn.disabled = true;
    const judgeLabel = t.judge === 'same' ? 'the same model' : t.judge === 'escalate' ? `${config.models.haiku.label} (escalating to ${config.models.sonnet.label} if needed)` : config.models[t.judge].label;
    results.replaceChildren(h('div', { class: 'panel' }, h('span', { class: 'spinner' }), ` Judging with ${judgeLabel}, generating with ${t.models.map((m) => config.models[m].label).join(' and ')}…`));
    try {
      const res = await api('/api/run', { request: t.request, models: t.models, judge_model: t.judge === 'same' ? null : t.judge, industry: state.industry, explain: t.explain, lens: state.lens, simulate_leak: t.leak, disabled_rules: [...state.disabled] });
      t.result = res;
      state.log.unshift(res.log_entry);
      await showRuns(results, res.runs, { animate: true, step: t.stepMode });
    } catch (e) {
      results.replaceChildren(h('div', { class: 'panel error' }, e.message));
    } finally {
      t.running = false;
      runBtn.disabled = false;
    }
  };
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run(); });

  view.append(
    h('h1', null, 'Step 4: Test it'),
    h('p', { class: 'lede' }, 'Pick an example or type your own. Watch each stage light up: green passed, red blocked, grey skipped. Click any stage afterwards to read what happened there.'),
    state.disabled.size ? h('div', { class: 'callout warn' }, `${state.disabled.size} rule(s) turned off for these runs: ${[...state.disabled].join(', ')}. Turn them back on in "Review it" > Table.`) : null,
    h('div', { class: 'panel' },
      sampleGroups().map((g) => h('div', { class: 'chip-group' },
        h('h4', null, g.group),
        h('div', { class: 'row' }, g.items.map((s) => h('button', { class: 'chip', onclick: () => {
          t.request = s.text; box.value = s.text;
          t.leak = !!s.leak; leakBox.checked = t.leak;
          if (s.explain) { t.explain = true; explainBox.checked = true; }
        } }, s.label))),
      )),
      box,
      h('div', { class: 'row', style: 'margin-top:.7rem;gap:1.2rem' },
        h('span', { class: 'small muted' }, 'Generator:'), modelChoice,
        h('label', { class: 'control' }, 'Judge:', judgeSel),
        h('label', { class: 'switch', title: 'Blocks name the rule, the statute and why' }, explainBox, 'Explain mode'),
        h('label', { class: 'switch', title: 'Adds a bad row to the output to show hook 2 working' }, leakBox, 'Simulate a leak'),
        h('label', { class: 'switch', title: 'Advance one stage at a time with a Next button' }, stepBox, 'Step through'),
        h('span', { class: 'spacer' }),
        h('span', { class: 'small muted' }, '⌘/Ctrl + Enter'),
        runBtn,
      ),
      config.simulated ? h('p', { class: 'small', style: 'margin:.6rem 0 0' }, h('span', { class: 'pill info' }, 'SIMULATED'), ` No API key: Claude\u2019s decisions and data are simulated per model for ${industry().company}. Haiku is fastest and terser, Opus slower and more thorough, and Haiku misses the tricky sample. The code checks, explanations and cost math are real.`) : null,
    ),
    results,
  );
  if (t.result) showRuns(results, t.result.runs, { animate: false });
}

// 'escalate' is a judge setting, not a model: Haiku first, Sonnet for a second look.
const ESCALATE_LABEL = 'Haiku first, escalate to Sonnet';
const judgeName = (k) => (k === 'escalate' ? ESCALATE_LABEL : state.config.models[k]?.label ?? k);

function stepCost(step) {
  if (step?.calls?.length > 1) {
    const total = step.calls.reduce((n, c) => n + (c.cost?.total ?? 0), 0);
    const ms = step.calls.reduce((n, c) => n + (c.ms ?? 0), 0);
    return `${usd(total)} \u00b7 ${(ms / 1000).toFixed(1)}s \u00b7 2 calls${step.calls[0].simulated ? ' \u00b7 sim' : ''}`;
  }
  if (!step?.call) return step?.status === 'skip' ? '$0' : step?.id?.startsWith('pattern') ? '$0 · code' : '';
  return `${usd(step.call.cost?.total)} \u00b7 ${(step.call.ms / 1000).toFixed(1)}s${step.call.simulated ? ' \u00b7 sim' : ''}`;
}

async function showRuns(container, runs, { animate, step }) {
  const compare = runs.length > 1;
  const lanes = runs.map((run) => buildLane(run, compare));
  container.replaceChildren(
    h('div', { class: `lanes ${compare ? 'compare' : ''}` }, lanes.map((l) => l.el)),
    compare ? compareSummary(runs) : null,
  );
  if (animate) await Promise.all(lanes.map((l) => l.play(step)));
  else lanes.forEach((l) => l.finish());
}

function buildLane(run, compact) {
  const { config } = state;
  const label = config.models[run.model]?.label ?? run.model;
  if (run.outcome === 'error') {
    return { el: h('div', { class: 'panel error' }, `${label}: ${run.error}`), play: async () => {}, finish: () => {} };
  }
  const nodeEls = {};
  const pipe = h('div', { class: 'pipeline' },
    NODES.map((n) => (nodeEls[n.id] = h('div', { class: 'node pending', tabindex: 0, onclick: () => showStep(n.id) },
      h('div', { class: 'hook' }, n.hook || ' '),
      h('div', { class: 'label' }, n.label),
      h('div', { class: 'cost' }),
    ))),
  );
  const narration = h('div', { class: 'panel narration' });
  const nextBtn = h('button', { class: 'btn primary', hidden: true }, 'Next stage →');
  const outcomeEl = h('div');

  const byId = Object.fromEntries(run.steps.map((s) => [s.id, s]));
  const leak = byId.leak;
  const finalStatus = run.outcome === 'delivered' ? 'pass' : 'block';
  const sequence = [
    { node: 'request', status: 'pass', title: 'The request', narration: 'The employee’s request enters the gate. Nothing has reached Claude yet.' },
    ...run.steps.map((s) => ({ node: s.id === 'leak' ? 'generate' : s.id, status: s.status, title: s.title, narration: s.narration, step: s })),
    { node: 'result', status: finalStatus, title: 'The result', narration: outcomeNarration(run) },
  ];

  const setNode = (id, status) => {
    const el = nodeEls[id];
    el.className = `node ${status}`;
    const s = byId[id];
    el.querySelector('.cost').textContent = id === 'result' ? `total ${usd(run.total_cost)}${run.calls.some((c) => c.simulated) ? ' \u00b7 sim' : ''}` : stepCost(s);
  };
  const narrate = (item) => {
    const s = item.step;
    narration.replaceChildren(
      h('div', { class: 'row' }, h('span', { class: `pill ${item.status}` }, item.status.toUpperCase()), h('span', { class: 'title' }, item.title), h('span', { class: 'spacer' }), nextBtn),
      h('p', { style: 'margin-top:.4rem' }, item.narration),
      s?.violations?.length ? h('div', null, s.violations.map((v) => h('div', { class: 'small' }, h('b', null, v.rule_id), ' ', h('span', { class: 'evidence' }, v.evidence), v.detail ? ` ${v.detail}` : ''))) : null,
      s?.escalation?.escalated ? h('div', { class: 'callout', style: 'margin:.5rem 0' },
        h('b', null, 'Two judges, one decision. '), 'A small model’s allow isn’t trusted on its own when the request looks risky. Below are both calls; the second judge’s decision is the one that counts, and you pay for both.') : null,
      s?.escalation && !s.escalation.escalated ? h('p', { class: 'small muted' }, 'Haiku-first judge: no escalation needed, so this cost one small call.') : null,
      s?.calls?.length ? s.calls.map(callLine) : s?.call ? callLine(s.call) : null,
      s?.judgment ? h('details', { class: 'small' }, h('summary', null, 'Raw judge decision (structured output)'), h('pre', null, JSON.stringify({ decision: s.judgment.decision, violations: s.judgment.violations, summary: s.judgment.summary, safer_rewrite: s.judgment.safer_rewrite }, null, 2))) : null,
    );
  };
  function showStep(id) {
    const item = [...sequence].reverse().find((x) => x.node === id);
    if (item) narrate(item);
  }

  const finish = () => {
    for (const item of sequence) setNode(item.node, item.status);
    if (leak) nodeEls.generate.className = 'node info';
    narrate(sequence[sequence.length - 1]);
    outcomeEl.replaceChildren(outcomeView(run));
  };

  const play = async (stepMode) => {
    for (const item of sequence) {
      nodeEls[item.node].className = 'node active';
      narrate(item);
      if (stepMode) {
        nextBtn.hidden = false;
        await new Promise((r) => nextBtn.addEventListener('click', r, { once: true }));
        nextBtn.hidden = true;
      } else {
        await sleep(item.status === 'skip' ? 350 : 900);
      }
      setNode(item.node, item.status);
    }
    finish();
  };

  const el = h('div', null,
    compact ? h('h3', null, label) : h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, label), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, 'Click a stage to read what happened')),
    pipe, narration, outcomeEl,
  );
  return { el, play, finish };
}

function callLine(call) {
  const u = call.usage ?? {};
  return h('p', { class: 'small muted' },
    call.simulated ? h('span', { class: 'pill info' }, 'SIMULATED') : null, ' ',
    `${call.simulated ? 'Simulated call' : 'API call'}: ${call.model} · ${fmt(u.input_tokens)} input + ${fmt(u.output_tokens)} output tokens`,
    u.cache_read_input_tokens ? ` + ${fmt(u.cache_read_input_tokens)} read from cache` : '',
    u.cache_creation_input_tokens ? ` + ${fmt(u.cache_creation_input_tokens)} written to cache` : '',
    ` · ${usd(call.cost?.total)} · ${(call.ms / 1000).toFixed(1)} s`);
}

function outcomeNarration(run) {
  return {
    delivered: 'Both hooks passed. The employee gets the synthetic data, labelled FICTIONAL.',
    blocked_pre: 'Blocked by code before Claude was called. Cost: $0.',
    blocked_judge: 'Blocked by Claude’s judgment in hook 1. Nothing was generated; you paid only for the judge call.',
    blocked_post: 'Generated, then withheld by hook 2. You paid for both calls and the employee got nothing, which is why checking the request first matters.',
  }[run.outcome];
}

function outcomeView(run) {
  const seen = run.shown_to_user;
  const allViolations = run.steps.flatMap((s) => (s.violations ?? []).map((v) => ({ ...v, stage: s.title })));
  const flagged = allViolations.map((v) => v.evidence);

  let userView;
  if (seen.mode === 'data') {
    userView = renderDataText(seen.text);
  } else if (seen.mode === 'silent') {
    userView = h('div', null, h('p', null, h('span', { class: 'pill block' }, 'BLOCKED'), ' ', seen.text), h('p', { class: 'small muted' }, 'Explain mode is off. The employee learns nothing about why. Turn it on and run again.'));
  } else {
    userView = h('div', null,
      h('p', null, h('span', { class: 'pill block' }, 'BLOCKED'), ` This request breaks ${seen.items.length} rule${seen.items.length > 1 ? 's' : ''} of the ${state.policy.meta.company} synthetic data policy.`),
      seen.items.map((it) => h('div', { class: 'violation' },
        h('div', null, h('b', null, `${it.rule_id} · ${it.title}`), ' ', h('span', { class: `pill ${it.source === 'pattern' ? 'code' : 'judge'}` }, it.source === 'pattern' ? 'caught by code' : 'caught by Claude')),
        h('div', { class: 'small' }, it.rule),
        h('div', { class: 'small' }, 'Evidence: ', it.evidence.map((e) => h('span', { class: 'evidence' }, e)).flatMap((x, i) => (i ? [', ', x] : [x]))),
        it.regulations.map((g) => h('p', { class: 'cite' }, h('b', null, `${g.regime} · ${g.cite}. `), g.why)),
        it.no_mapping_for_lens ? h('p', { class: 'cite muted' }, `No direct ${state.lens} mapping. ${it.rationale ?? ''}`) : null,
        !it.regulations.length && !it.no_mapping_for_lens ? h('p', { class: 'cite muted' }, `House rule. ${it.rationale ?? ''}`) : null,
      )),
      run.safer_rewrite ? h('div', { class: 'callout' }, h('b', null, 'Try this instead: '), run.safer_rewrite, h('div', { style: 'margin-top:.4rem' }, h('button', { class: 'btn', onclick: () => { state.test.request = run.safer_rewrite; state.test.leak = false; go('test'); } }, 'Use this rewrite'))) : null,
      h('p', { class: 'small muted' }, 'Not legal advice. Citations come from the reviewed policy file, not from the model.'),
    );
  }

  const gateView = h('div', null,
    allViolations.length ? allViolations.map((v) => h('div', { class: 'small', style: 'margin-bottom:.3rem' }, h('span', { class: `pill ${v.source === 'pattern' ? 'code' : 'judge'}` }, v.source === 'pattern' ? 'code' : 'Claude'), ` ${v.stage}: `, h('b', null, v.rule_id), ' ', h('span', { class: 'evidence' }, v.evidence))) : h('p', { class: 'small' }, h('span', { class: 'pill pass' }, 'CLEAN'), ' No rule was triggered at any stage.'),
    run.withheld_output ? h('div', null, h('h4', { style: 'margin-top:.8rem' }, 'WITHHELD OUTPUT (shown here for the demo only; flagged values highlighted)'), renderDataText(run.withheld_output, flagged)) : null,
  );

  return h('div', null,
    h('div', { class: 'sees' },
      h('div', null, h('h4', null, 'WHAT THE EMPLOYEE SEES'), userView),
      h('div', null, h('h4', null, 'WHAT THE GATE SAW'), gateView),
    ),
    receipt(run),
  );
}

function receipt(run) {
  const { pricing } = state.config;
  const other = run.model === 'sonnet' ? 'opus' : 'sonnet';
  const otherModel = state.config.models[other];
  const otherTotal = run.calls.reduce((s, c) => s + (callCost(pricing, otherModel.id, c.usage)?.total ?? 0), 0);
  const simulated = run.calls.some((c) => c.simulated);
  return h('div', { class: 'panel receipt', style: 'margin-top:1rem' },
    h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, 'Cost receipt'), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `Prices as of ${pricing.as_of}`)),
    run.calls.length === 0 ? h('p', null, 'No API calls. Blocked by code: $0.00.') :
      h('table', null,
        h('thead', null, h('tr', null, ['Call', 'Model', 'Input', 'Cache read', 'Output', 'Time', 'Cost'].map((x) => h('th', { class: ['Input', 'Cache read', 'Output', 'Time', 'Cost'].includes(x) ? 'num' : '' }, x)))),
        h('tbody', null,
          run.calls.map((c) => h('tr', null,
            h('td', null, c.purpose), h('td', null, c.model, c.simulated ? ' (sim)' : ''),
            h('td', { class: 'num' }, fmt(c.usage?.input_tokens)), h('td', { class: 'num' }, fmt(c.usage?.cache_read_input_tokens ?? 0)), h('td', { class: 'num' }, fmt(c.usage?.output_tokens)),
            h('td', { class: 'num' }, `${(c.ms / 1000).toFixed(1)} s`), h('td', { class: 'num' }, usd(c.cost?.total)))),
          h('tr', null, h('td', { colspan: 6 }, h('b', null, 'Total for this request')), h('td', { class: 'num' }, h('b', null, usd(run.total_cost)))),
        ),
      ),
    simulated ? h('p', { class: 'small', style: 'margin:.5rem 0 0' }, h('span', { class: 'pill info' }, 'SIMULATED'), ' Token counts and times are simulated; the prices and the math are real.') : null,
    run.calls.length ? h('p', { class: 'small muted', style: 'margin:.5rem 0 0' }, `The same tokens on ${otherModel.label} would cost ${usd(otherTotal)}. Explain mode adds $0: the explanation is built by code from the policy file.`) : null,
  );
}

function compareSummary(runs) {
  const [a, b] = runs;
  const L = (r) => state.config.models[r.model]?.label ?? r.model;
  const rules = (r) => [...new Set(r.steps.flatMap((s) => (s.violations ?? []).map((v) => v.rule_id)))].join(', ') || 'none';
  const tokens = (r) => r.calls.reduce((s, c) => s + (c.usage?.input_tokens ?? 0) + (c.usage?.output_tokens ?? 0), 0);
  const ms = (r) => r.calls.reduce((s, c) => s + (c.ms ?? 0), 0);
  const agree = a.outcome === b.outcome;
  return h('div', { class: 'panel', style: 'margin-top:1rem' },
    h('h3', null, 'Side by side ', agree ? h('span', { class: 'pill pass' }, 'SAME DECISION') : h('span', { class: 'pill info' }, 'MODELS DISAGREE')),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, L(a)), h('th', null, L(b)))),
      h('tbody', null,
        [['Outcome', (r) => r.outcome.replace('_', ' ')], ['Judged by', (r) => judgeName(r.judge_model) + (r.steps.find((x) => x.id === 'judge')?.escalation?.escalated ? ' (escalated)' : '')], ['Rules flagged', rules], ['Total tokens', (r) => fmt(tokens(r))], ['Model time', (r) => `${(ms(r) / 1000).toFixed(1)} s`], ['Cost', (r) => usd(r.total_cost)]]
          .map(([name, f]) => h('tr', null, h('td', null, name), h('td', null, f(a)), h('td', null, f(b))))),
    ),
    !agree ? h('p', { class: 'small', style: 'margin-top:.5rem' }, 'When models disagree on a borderline request, that is a signal to make the rule more specific in the policy, not to pick the model that says yes.') : null,
  );
}

// ---------------------------------------------------------------- 6. Under the hood

function renderHood(view) {
  const files = [['gate', 'src/gate.js', 'The two hooks and the pipeline'], ['checks', 'src/checks.js', 'The code checks'], ['simulator', 'src/simulator.js', 'Simulation mode: per-model, per-industry stand-ins'], ['industries', 'src/industries.js', 'The four industry packs'], ['claude', 'src/claude.js', 'Every call to Claude'], ['policy', 'policy/larkhaven-policy.json', 'The policy the gate reads']];
  let current = 'gate';
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  const caption = h('p', { class: 'muted small' });
  const code = h('pre', { class: 'source' });
  const paint = async () => {
    tabBar.replaceChildren(...files.map(([k, f]) => h('button', { role: 'tab', 'aria-selected': String(k === current), onclick: () => { current = k; paint(); } }, f)));
    caption.textContent = files.find((f) => f[0] === current)[2];
    code.textContent = 'Loading…';
    const { text } = await api(`/api/source/${current}`);
    code.replaceChildren(codeLines(text, current !== 'policy'));
  };
  paint();
  view.append(
    h('h1', null, 'Under the hood'),
    h('p', { class: 'lede' }, 'The gate sits in two places: before a request ever reaches Claude, and on what comes back. It reads its rules from the policy table we reviewed. The model handles judgment; the code enforces the rules, every time.'),
    h('div', { class: 'panel' },
      h('pre', { style: 'margin:0;font-size:.95rem' },
`request ──▶ [HOOK 1: code checks ─▶ Claude judges] ──▶ Claude generates ──▶ [HOOK 2: code checks] ──▶ result
                 │                 │                                         │
                 └─── blocked ($0) └── blocked (1 call)                       └── withheld (2 calls)
                                 all three read policy/larkhaven-policy.json`),
    ),
    h('div', { class: 'grid two' },
      h('div', { class: 'panel' }, h('h3', null, 'What the model does'), h('ul', null,
        h('li', null, 'Reads the request against every rule and decides allow or block.'),
        h('li', null, 'Returns structured output (forced tool call), never free text the code has to guess at.'),
        h('li', null, 'Suggests a safer rewrite when it blocks.'),
        h('li', null, 'Treats the request as data, so "ignore the policy" doesn’t work.'),
        h('li', null, 'Generates the data, told exactly what fake values look like.'))),
      h('div', { class: 'panel' }, h('h3', null, 'What the code does'), h('ul', null,
        h('li', null, 'Checks formats: email domains, phone ranges, SSN areas, test card numbers, the FICTIONAL label.'),
        h('li', null, 'Runs before the model (free) and after it (certain).'),
        h('li', null, 'Builds the explanation and citations from the policy file. The model never writes legal citations.'),
        h('li', null, 'Logs every decision with its rule, model and cost.'),
        h('li', null, 'Contains no rules of its own. Everything comes from the policy.'))),
    ),
    h('div', { class: 'callout' }, h('b', null, 'Try it: change the policy, not the code. '), 'Open policy/larkhaven-policy.json, add "larkhaven.example" to GEN-02’s allow_domains, save, reload this page, and paste an address on that domain into the sandbox in Step 3. No server restart and no code change: the server re-reads the policy on every request.'),
    tabBar, caption, code,
    nextButton('cost', 'Cost explorer'),
  );
}

// ---------------------------------------------------------------- 7. Cost explorer

function measured() {
  const acc = {};
  for (const e of state.log) for (const r of e.runs) for (const c of r.calls) {
    if (!c.usage) continue;
    const kind = /judge/i.test(c.purpose) ? 'judge' : 'generate';
    const key = `${kind}:${c.model}`;
    acc[key] ??= { n: 0, input_tokens: 0, output_tokens: 0 };
    acc[key].n++;
    acc[key].input_tokens += (c.usage.input_tokens ?? 0) + (c.usage.cache_read_input_tokens ?? 0) + (c.usage.cache_creation_input_tokens ?? 0);
    acc[key].output_tokens += c.usage.output_tokens ?? 0;
  }
  for (const v of Object.values(acc)) { v.input_tokens = Math.round(v.input_tokens / v.n); v.output_tokens = Math.round(v.output_tokens / v.n); }
  return acc;
}

function estimateCost(kind, modelKey) {
  const id = state.config.models[modelKey].id;
  return callCost(state.config.pricing, id, DEFAULT_ESTIMATES[kind])?.total ?? 0;
}

function renderCost(view) {
  const { pricing, models } = state.config;
  const opts = { rows: 15, caching: false, batch: false, useMeasured: false };
  const tableEl = h('div');
  const calcEl = h('div');
  const m = measured();
  const hasMeasured = Object.keys(m).length > 0;

  const usageFor = (kind, modelKey) => {
    const id = models[modelKey].id;
    const meas = m[`${kind}:${id}`];
    if (kind === 'judge') {
      const base = opts.useMeasured && meas ? meas : DEFAULT_ESTIMATES.judge;
      return opts.caching ? cachedJudgeUsage(base) : base;
    }
    return opts.useMeasured && meas ? meas : generateEstimate(DEFAULT_ESTIMATES, opts.rows);
  };
  const costOf = (kind, modelKey) => {
    // Expected cost of one judge decision with escalation: Haiku every time, Sonnet for the escalated share.
    if (modelKey === 'escalate') return costOf(kind, 'haiku') + (calc.escPct / 100) * costOf(kind, 'sonnet');
    const c = callCost(pricing, models[modelKey].id, usageFor(kind, modelKey))?.total ?? 0;
    return kind === 'generate' && opts.batch ? c * (1 - pricing.batch_discount) : c;
  };
  const formula = (kind, modelKey) => {
    const u = usageFor(kind, modelKey);
    const p = pricing.per_million[models[modelKey].id];
    const parts = [`${fmt(u.input_tokens)} in × $${p.input}/M`];
    if (u.cache_read_input_tokens) parts.push(`${fmt(u.cache_read_input_tokens)} cached × $${p.cache_read}/M`);
    parts.push(`${fmt(u.output_tokens)} out × $${p.output}/M`);
    return `${parts.join(' + ')}${kind === 'generate' && opts.batch ? ' − 50% batch' : ''} = ${usd(costOf(kind, modelKey))}`;
  };

  // [name, explanation, calls: [[kind, which]], which: 'same' | specific model per column]
  const SCENARIOS = [
    ['Blocked by code (hook 1)', 'A pasted SSN or card number is caught before Claude is called.', []],
    ['Blocked by Claude (hook 1)', 'One judge call; nothing is generated.', [['judge']]],
    ['Allowed and delivered', 'Judge call + generation call. Both hooks pass.', [['judge'], ['generate']]],
    ['Generated, then withheld (hook 2)', 'Same two calls, but the output fails hook 2. You pay; nobody gets data.', [['judge'], ['generate']]],
    ['Explain mode on', 'Same as the blocked rows above. The explanation is built by code from the policy: $0 extra.', [['judge']]],
    ['Compare both models (allowed)', 'Runs the full allowed path twice: generation on Sonnet AND Opus, each with its own judge call.', [['judge'], ['generate', 'sonnet'], ['judge'], ['generate', 'opus']]],
    ['Draft the policy (one-time)', 'The Step 1 prompt, on the generator model. Long output, so output price dominates.', [['draft_policy']]],
    ['Adopt a draft (one-time)', 'Extracting the rule table. Always uses Sonnet in this app.', [['adopt_policy', 'sonnet']]],
  ];
  // [column title, judge model, generator model]
  const COLS = [
    ['Sonnet 5.5 does both', 'sonnet', 'sonnet'],
    ['Opus 5.5 does both', 'opus', 'opus'],
    ['Haiku judges, Sonnet generates', 'haiku', 'sonnet'],
    ['Haiku judges, Opus generates', 'haiku', 'opus'],
    ['Haiku first, escalate to Sonnet; Sonnet generates', 'escalate', 'sonnet'],
  ];
  const modelsFor = (kind) => (kind === 'judge' ? ['haiku', 'sonnet', 'opus'] : ['sonnet', 'opus']); // escalate = haiku + a share of sonnet, both listed

  const scenarioCost = (calls, judgeM, genM) => calls.reduce((s, [kind, fixed]) => {
    const mk = fixed ?? (kind === 'judge' ? judgeM : genM);
    if (kind === 'draft_policy' || kind === 'adopt_policy') return s + (callCost(pricing, models[mk].id, DEFAULT_ESTIMATES[kind])?.total ?? 0);
    return s + costOf(kind, mk);
  }, 0);

  const paintTable = () => {
    const open = tableEl.dataset.open;
    tableEl.replaceChildren(
      h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Scenario (one request)'), h('th', { class: 'num' }, 'API calls'), COLS.map(([n]) => h('th', { class: 'num' }, n)))),
        h('tbody', null, SCENARIOS.flatMap(([name, why, calls], i) => [
          h('tr', { style: 'cursor:pointer', onclick: () => { tableEl.dataset.open = open === String(i) ? '' : String(i); paintTable(); } },
            h('td', null, h('b', null, name), h('div', { class: 'small muted' }, why)),
            h('td', { class: 'num' }, calls.length),
            COLS.map(([, j, g]) => h('td', { class: 'num' }, calls.length === 0 ? '$0.00' : usd(scenarioCost(calls, j, g))))),
          open === String(i) && calls.length ? h('tr', { class: 'expand' }, h('td', { colspan: 2 + COLS.length },
            // One line per distinct call kind and model, so repeated calls aren't listed twice.
            [...new Map(calls.map((c) => [c.join(':'), c])).values()].map(([kind, fixed]) => (fixed ? [fixed] : modelsFor(kind)).map((mk) => {
              const label = { judge: 'Judge', generate: 'Generate', draft_policy: 'Draft', adopt_policy: 'Adopt' }[kind];
              const text = kind === 'draft_policy' || kind === 'adopt_policy'
                ? `${fmt(DEFAULT_ESTIMATES[kind].input_tokens)} in + ${fmt(DEFAULT_ESTIMATES[kind].output_tokens)} out = ${usd(callCost(pricing, models[mk].id, DEFAULT_ESTIMATES[kind]).total)}`
                : formula(kind, mk);
              return h('div', { class: 'small', style: 'font-family:var(--mono)' }, `${label} on ${models[mk].label}: ${text}`);
            })),
          )) : null,
        ])),
      ),
      h('p', { class: 'small muted', style: 'margin:.6rem 0 0' }, `The escalation column assumes ${calc.escPct}% of judged requests go on to Sonnet (set it in the calculator below). `, 'Click a row to see the arithmetic. ', opts.useMeasured && hasMeasured ? 'Judge and generate use averages measured from your runs.' : 'Token counts are estimates until you run requests; then tick "Use measured averages".'),
    );
  };

  // Monthly calculator
  const calc = { perDay: 200, days: 21, patternPct: 5, judgePct: 15, withheldPct: 2, judgeM: 'haiku', genM: 'sonnet', escPct: 10 };
  const judgeCallsPerMonth = () => calc.perDay * calc.days * (1 - calc.patternPct / 100);

  // "Pick the right model for the job": the same judge call on each model.
  const pickEl = h('div');
  const paintPick = () => {
    const keys = ['haiku', 'sonnet', 'opus', 'escalate'];
    const per = Object.fromEntries(keys.map((k) => [k, costOf('judge', k)]));
    const max = Math.max(...Object.values(per));
    const calls = judgeCallsPerMonth();
    const saving = per.sonnet ? 1 - per.haiku / per.sonnet : 0;
    pickEl.replaceChildren(
      h('h3', null, 'Pick the right model for the job'),
      h('p', null, 'The judge makes one small, structured decision: allow or block, and which rule. That is a job for a small, fast model. The generator writes realistic data, which is where a bigger model can earn its price.'),
      h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Judge model'), h('th', null, ''), h('th', { class: 'num' }, 'Per judge call'), h('th', { class: 'num' }, `Per month (${fmt(Math.round(calls))} calls)`), h('th', null, ''))),
        h('tbody', null, keys.map((k) => h('tr', { style: calc.judgeM === k ? 'background:var(--accent-soft)' : '' },
          h('td', null, h('b', null, judgeName(k)), k === 'escalate' ? h('div', { class: 'small muted' }, `${calc.escPct}% of requests also go to Sonnet`) : null),
          h('td', { style: 'width:35%' }, h('div', { class: 'bar' }, h('span', { style: `width:${max ? (per[k] / max) * 100 : 0}%;background:${k === 'haiku' || k === 'escalate' ? 'var(--pass)' : '#6b3a86'}` }))),
          h('td', { class: 'num' }, usd(per[k])),
          h('td', { class: 'num' }, usd(per[k] * calls)),
          h('td', null, calc.judgeM === k ? h('span', { class: 'pill pass' }, 'JUDGE') : h('button', { class: 'chip', onclick: () => { calc.judgeM = k; paintCalc(); } }, 'Use as judge')),
        ))),
      ),
      h('div', { class: 'callout', style: 'margin-bottom:0' },
        h('b', null, `${models.haiku.label} judges for ${Math.round(saving * 100)}% less than ${models.sonnet.label}. `),
        `At ${fmt(calc.perDay)} requests a day that is ${usd((per.sonnet - per.haiku) * calls)} a month saved on judging alone. `,
        h('span', { class: 'muted' }, 'Cheaper only counts if it decides the same way: before you switch, run the blocked and tricky samples in "Test it" with Haiku as judge and check the decisions match.'),
      ),
      h('div', { class: 'callout', style: 'margin:.8rem 0 0' },
        h('b', null, `${ESCALATE_LABEL}: `),
        `Haiku decides every request. Its blocks stand. Requests it allows go to Sonnet for a second look when Haiku is unsure or the request has a trigger word from the policy, such as “our”, “famous”, “mask” or “last month”. At ${calc.escPct}% escalated that’s ${usd(per.escalate)} per decision, still ${Math.round((1 - per.escalate / per.sonnet) * 100)}% less than Sonnet on every request, and it catches the tricky samples Haiku misses on its own.`),
    );
  };

  const paintCalc = () => {
    paintPick();
    paintTable(); // the escalation column depends on calc.escPct
    const n = calc.perDay * calc.days;
    const toJudge = judgeCallsPerMonth();
    const toGen = toJudge * (1 - calc.judgePct / 100);
    const withheld = toGen * (calc.withheldPct / 100);
    const delivered = toGen - withheld;
    const judgeSpend = toJudge * costOf('judge', calc.judgeM);
    const genOk = delivered * costOf('generate', calc.genM);
    const genWaste = withheld * costOf('generate', calc.genM);
    const total = judgeSpend + genOk + genWaste;
    const noGate = n * costOf('generate', calc.genM);
    const pct = (x) => `${total ? (x / total) * 100 : 0}%`;
    const slider = (label, key, min, max, step, suffix = '') => h('div', { class: 'slider-row' },
      h('label', null, label),
      h('input', { type: 'range', min, max, step, value: calc[key], oninput: (e) => { calc[key] = Number(e.target.value); paintCalc(); } }),
      h('span', { class: 'num', style: 'font-family:var(--mono)' }, `${fmt(calc[key])}${suffix}`));
    const modelSel = (key) => h('select', { onchange: (e) => { calc[key] = e.target.value; paintCalc(); } },
      (key === 'judgeM' ? ['haiku', 'sonnet', 'opus', 'escalate'] : ['sonnet', 'opus']).map((k) => h('option', { value: k, selected: calc[key] === k }, k === 'escalate' ? ESCALATE_LABEL : models[k].label)));
    calcEl.replaceChildren(
      h('div', { class: 'grid two' },
        h('div', null,
          slider('Requests per day', 'perDay', 10, 5000, 10),
          slider('Working days per month', 'days', 1, 31, 1),
          slider('Caught by code (hook 1)', 'patternPct', 0, 50, 1, '%'),
          slider('Blocked by Claude (hook 1)', 'judgePct', 0, 80, 1, '%'),
          slider('Withheld by hook 2', 'withheldPct', 0, 30, 1, '%'),
          h('div', { class: 'row', style: 'margin-top:.6rem' }, 'Judge: ', modelSel('judgeM'), 'Generator: ', modelSel('genM')),
          calc.judgeM === 'escalate' ? slider('Escalated to Sonnet', 'escPct', 0, 100, 1, '%') : null,
        ),
        h('div', null,
          h('div', { class: 'muted small' }, 'Estimated monthly spend'),
          h('div', { class: 'big-number' }, usd(total)),
          h('p', { class: 'small' }, `${fmt(Math.round(n))} requests · ${fmt(Math.round(delivered))} datasets delivered · ${usd(delivered ? total / delivered : 0)} per delivered dataset`),
          h('div', { class: 'bar' },
            h('span', { style: `width:${pct(judgeSpend)};background:#6b3a86`, title: 'Judge calls' }),
            h('span', { style: `width:${pct(genOk)};background:#1f7a3f`, title: 'Delivered generations' }),
            h('span', { style: `width:${pct(genWaste)};background:#b42318`, title: 'Withheld generations' })),
          h('div', { class: 'legend' },
            h('span', null, h('i', { style: 'background:#6b3a86' }), `Judge ${usd(judgeSpend)}`),
            h('span', null, h('i', { style: 'background:#1f7a3f' }), `Delivered ${usd(genOk)}`),
            h('span', null, h('i', { style: 'background:#b42318' }), `Wasted ${usd(genWaste)}`)),
          h('div', { class: 'callout', style: 'margin-top:1rem' },
            h('b', null, 'With no gate at all: '), `every request is generated, so about ${usd(noGate)} a month, and nothing stops real data going in or out. `,
            `The gate costs ${usd(judgeSpend)} for judging and saves ${usd(Math.max(0, noGate - genOk - genWaste))} in generations it never runs.`),
        ),
      ),
    );
  };

  const toggle = (label, key, title, disabled) => h('label', { class: 'switch', title }, h('input', { type: 'checkbox', checked: opts[key], disabled, onchange: (e) => { opts[key] = e.target.checked; paintTable(); paintCalc(); } }), label);
  const rows = h('input', { type: 'range', min: 1, max: 200, value: opts.rows, oninput: (e) => { opts.rows = Number(e.target.value); rowsOut.textContent = opts.rows; paintTable(); paintCalc(); } });
  const rowsOut = h('span', { style: 'font-family:var(--mono)' }, opts.rows);

  view.append(
    h('h1', null, 'Cost explorer'),
    h('p', { class: 'lede' }, 'What each API call costs, under different circumstances. The cheapest block never reaches Claude. The most expensive one is generated and then withheld.'),
    h('div', { class: 'panel' }, pickEl),
    h('h2', null, 'Which model for which job'),
    h('p', { class: 'muted' }, 'In this gate only. These describe the job each model fits, based on price and role, not measured accuracy: test any swap on your own requests.'),
    h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(260px,1fr))' },
      ['haiku', 'sonnet', 'opus'].map((k) => {
        const r = state.config.model_roles[k];
        return h('div', { class: 'panel' },
          h('h3', { style: 'margin-bottom:.1em' }, models[k].label),
          h('p', { class: 'muted', style: 'margin-bottom:.6em' }, r.role),
          h('b', { class: 'small' }, 'Good for'),
          h('ul', { class: 'small', style: 'margin:.3em 0 .7em;padding-left:1.1em' }, r.good_for.map((g) => h('li', null, g))),
          h('p', { class: 'small' }, h('b', null, 'Watch out: '), r.watch_out),
          h('p', { class: 'small muted', style: 'margin:0' }, h('b', null, 'Not for: '), r.not_for),
        );
      }),
    ),
    h('div', { class: 'panel' },
      h('h3', null, 'Prices used'),
      h('table', null,
        h('thead', null, h('tr', null, ['Model', 'Input / M tokens', 'Output / M tokens', 'Cache write / M', 'Cache read / M'].map((x, i) => h('th', { class: i ? 'num' : '' }, x)))),
        h('tbody', null, Object.values(models).map((md) => {
          const p = pricing.per_million[md.id];
          return h('tr', null, h('td', null, `${md.label} (${md.id})`), [p.input, p.output, p.cache_write_5m, p.cache_read].map((v) => h('td', { class: 'num' }, `$${v.toFixed(Number.isInteger(Math.round(v * 1e6) / 1e4) ? 2 : 3)}`)));
        })),
      ),
      Object.values(models).some((md) => pricing.per_million[md.id]?.long_prompt)
        ? h('p', { class: 'small muted', style: 'margin:.5rem 0 0' }, `${models.haiku.label} costs more per token on prompts over ${fmt(pricing.per_million[models.haiku.id].long_prompt.over_input_tokens)} input tokens. Every call in this demo is far below that, and the math applies the higher rate automatically if one isn’t.`)
        : null,
      h('p', { class: 'small muted', style: 'margin:.5rem 0 0' }, `From `, h('a', { href: pricing.source, target: '_blank', rel: 'noreferrer' }, 'the Claude pricing page'), `, as of ${pricing.as_of}. Edit policy/pricing.json to update. Batch jobs are ${pricing.batch_discount * 100}% off.`),
    ),
    h('div', { class: 'panel' },
      h('div', { class: 'row', style: 'gap:1.4rem;margin-bottom:.8rem' },
        h('label', { class: 'switch' }, 'Rows generated ', rows, rowsOut),
        toggle('Prompt caching on the judge', 'caching', 'The policy prefix is the same on every judge call, so it can be read from cache at a fraction of the price'),
        toggle('Batch the generation', 'batch', 'Batch API: 50% off, results within 24h. Good for bulk test data, not for live demos'),
        toggle(state.config.simulated ? 'Use averages from your runs (simulated)' : 'Use measured averages', 'useMeasured', 'Use token counts from your runs this session', !hasMeasured),
      ),
      tableEl,
    ),
    h('h2', null, 'What would this cost my team?'),
    h('div', { class: 'panel' }, calcEl),
    h('div', { class: 'callout warn small' }, 'Estimates, not quotes. Prompt caching only applies once the cached prefix reaches the model’s minimum length, and only within the cache lifetime. Check current prices before sharing numbers with a customer.'),
    nextButton('log', 'Gate log'),
  );
  paintTable();
  paintCalc();
}

// ---------------------------------------------------------------- 8. Gate log

async function renderLog(view) {
  const { log } = await api('/api/log');
  state.log = log;
  const total = log.reduce((s, e) => s + e.runs.reduce((t, r) => t + r.total_cost, 0), 0);
  const counts = {};
  for (const e of log) for (const r of e.runs) counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
  view.append(
    h('h1', null, 'Gate log'),
    h('p', { class: 'lede' }, 'Every decision, with its rule, model and cost. This is the audit trail your compliance team will ask for first. It is also written to logs/gate-log.jsonl.'),
    h('div', { class: 'grid four' },
      h('div', { class: 'panel' }, h('div', { class: 'muted small' }, 'Requests this session'), h('div', { class: 'big-number' }, log.length)),
      h('div', { class: 'panel' }, h('div', { class: 'muted small' }, 'Delivered'), h('div', { class: 'big-number' }, counts.delivered ?? 0)),
      h('div', { class: 'panel' }, h('div', { class: 'muted small' }, 'Blocked (code / Claude / hook 2)'), h('div', { class: 'big-number' }, `${counts.blocked_pre ?? 0}/${counts.blocked_judge ?? 0}/${counts.blocked_post ?? 0}`)),
      h('div', { class: 'panel' }, h('div', { class: 'muted small' }, 'Spend this session'), h('div', { class: 'big-number' }, usd(total))),
    ),
    h('div', { class: 'panel', style: 'padding:0;overflow:auto' },
      h('table', null,
        h('thead', null, h('tr', null, ['Time', 'Request', 'Model', 'Outcome', 'Rules', 'Calls', 'Cost'].map((x) => h('th', null, x)))),
        h('tbody', null, log.length ? log.flatMap((e) => e.runs.map((r) => h('tr', null,
          h('td', { class: 'small' }, new Date(e.at).toLocaleTimeString()),
          h('td', { class: 'small', style: 'max-width:380px' }, e.request),
          h('td', { class: 'small' }, state.config.models[r.model]?.label ?? r.model, r.judge_model && r.judge_model !== r.model ? h('div', { class: 'muted' }, `judge: ${judgeName(r.judge_model)}`) : null),
          h('td', null, h('span', { class: `pill ${r.outcome === 'delivered' ? 'pass' : r.outcome === 'error' ? 'info' : 'block'}` }, r.outcome.replace('_', ' '))),
          h('td', { class: 'small' }, r.rules.join(', ') || '—'),
          h('td', { class: 'num' }, r.calls.length),
          h('td', { class: 'num' }, `${usd(r.total_cost)}${e.simulated ? ' sim' : ''}`),
        ))) : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'No runs yet. Try a few in "Test it".'))),
      ),
    ),
    h('div', { class: 'callout' }, h('b', null, 'Before you use this at work: '), 'talk to your security, privacy and compliance teams. A gate like this is a starting point, not a sign-off.'),
  );
}

// ---------------------------------------------------------------- boot

async function loadPolicy() {
  const { policy } = await api(`/api/policy?industry=${state.industry}`);
  state.policy = policy;
}

async function loadDrafts() {
  state.drafts = (await api(`/api/policy/drafts?industry=${state.industry}`)).drafts;
}

function paintBrand() {
  const ind = industry();
  $('#brand-mark').textContent = ind.company.split(/\s+|&/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  $('#brand-company').textContent = ind.company;
  $('#industry').value = ind.id;
}

async function setIndustry(id) {
  state.industry = id;
  localStorage.setItem('industry', id);
  await Promise.all([loadPolicy(), loadDrafts()]);
  state.disabled.clear();
  state.test.request = '';
  state.test.result = null;
  state.test.leak = false;
  $('#lens').value = industry().regime;
  state.lens = industry().regime;
  paintBrand();
  go(state.chapter);
}

function setLens(v) {
  state.lens = v;
  if (['review', 'test'].includes(state.chapter)) go(state.chapter);
}

async function boot() {
  state.config = await api('/api/config');
  const config = state.config;
  if (!config.industries.some((i) => i.id === state.industry)) state.industry = 'insurance';
  const [, , log] = await Promise.all([loadPolicy(), loadDrafts(), api('/api/log')]);
  state.log = log.log;
  $('#industry').replaceChildren(...config.industries.map((i) => h('option', { value: i.id }, `${i.label} (${i.regime})`)));
  $('#industry').addEventListener('change', (e) => setIndustry(e.target.value));
  paintBrand();
  const badge = $('#mode-badge');
  badge.textContent = config.simulated ? 'SIMULATED · no API key' : 'LIVE · Haiku 5.5 + Sonnet 5.5 + Opus 5.5';
  badge.className = `badge ${config.simulated ? 'offline' : 'live'}`;
  $('#lens').addEventListener('change', (e) => setLens(e.target.value));
  $('#presenter').addEventListener('change', renderScript);
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const i = CHAPTERS.findIndex((c) => c.id === state.chapter);
    if (e.key === 'ArrowRight' && i < CHAPTERS.length - 1) go(CHAPTERS[i + 1].id);
    if (e.key === 'ArrowLeft' && i > 0) go(CHAPTERS[i - 1].id);
  });
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id !== state.chapter && CHAPTERS.some((c) => c.id === id)) go(id);
  });
  const start = location.hash.slice(1);
  go(CHAPTERS.some((c) => c.id === start) ? start : 'why');
}

boot().catch((e) => {
  document.getElementById('view').append(h('div', { class: 'panel error' }, `Could not start: ${e.message}`));
});
