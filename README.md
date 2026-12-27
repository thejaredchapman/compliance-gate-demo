# Compliance gate demo

**How do you test with sensitive data without using sensitive data?** You generate fake data with Claude, and you put a compliance gate in front of it. The gate is two hooks around every API call, and both read their rules from a policy file a human reviewed.

The demo company is **Larkhaven Mutual, a FICTIONAL insurer**. The same pattern applies to HIPAA, FERPA, ITAR and GDPR. A regulation lens in the UI shows every rule through each regime.

> Not legal advice. Talk to your security, privacy and compliance teams before using a gate like this.

## Run it

```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # or put it in .env
npm start                              # http://localhost:5180 (front page) · /demo (the app)
```

With no key, the app runs in **SIMULATION** mode, so you can rehearse or present with no network and no spend. See [Simulation mode](#simulation-mode).

| Env var | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Needed for live mode |
| `HAIKU_MODEL` | `claude-haiku-5-5` | Default judge |
| `SONNET_MODEL` | `claude-sonnet-5-5` | |
| `OPUS_MODEL` | `claude-opus-5-5` | |
| `PORT` / `HOST` | `5180` / `127.0.0.1` | Binds to localhost only: the API can rewrite the policy and spend credit |
| `OFFLINE` | — | `1` forces simulation mode even with a key |
| `SIM_DELAY` | — | `0` removes the short simulated "thinking" pauses |

## Front page

Live: https://thejaredchapman.github.io/compliance-gate-demo/. It updates itself: every push to `main` runs `.github/workflows/pages.yml`, which runs the tests, rebuilds the page with `npm run landing` and publishes it to GitHub Pages. If the tests fail, the live page stays as it was. You can also run it by hand from the repo's Actions tab.

`public/landing.html` is a single self-contained file, so it can also be hosted on GitHub Pages or anywhere else. Its "try the gate" widget plays back real runs of the gate in simulation mode: every sample in every industry, with each judge model. It's generated, so don't edit it by hand. Edit `site/landing.template.html` and run `npm run landing`. When the page is served by the demo's own server, its main button opens `/demo`; anywhere else, it links to GitHub.

## Industries

Pick one in the top bar. Each pack re-skins the same policy with a fictional company, rule wording, blocked examples, sample requests and a dataset shape. The rule IDs, code checks and citations stay identical: that's the point.

| Industry | Regime | Company (fictional) | Test data |
|---|---|---|---|
| Health & life insurance | HIPAA | Larkhaven Mutual | Policyholders |
| Higher education | FERPA | Brightwater University | Students |
| Aerospace & defense | ITAR | Halcyon Aerospace | Test-logistics records (generic fixtures only) |
| EU retail & e-commerce | GDPR | Marlowe & Finch | Customers, incl. UK numbers in the Ofcom drama range |

Only the insurance policy file can be adopted from a draft; the other industries are derived from it (`src/industries.js`).

## Simulation mode

`src/simulator.js` stands in for Claude when there's no API key, or when `OFFLINE=1`.

| Simulated | Real |
|---|---|
| The judge's decision, generated data, policy drafts | The policy, both hooks' code checks |
| Each model's latency and token counts | Explanations, citations, cost math (real prices × simulated tokens) |

The models behave the way they're positioned. **Haiku** is fastest and cheapest, names only the main rule, and **misses each industry's tricky sample**, which shows why you test a cheaper judge before switching. **Sonnet** is the balanced default. **Opus** is slower, costs more, and cites an extra rule where one applies. Results are deterministic: the same request on the same model always gives the same answer. Free-text requests that aren't samples fall back to a keyword stand-in, labelled as such. Everything simulated is marked SIMULATED or "sim" on screen, and simulated drafts are never saved or adoptable.

`npm test` checks every sample in every industry on every judge, and runs each pack's simulated data through the real hook 2.

## Which model does what

| Job | Model |
|---|---|
| Draft the policy (Step 1) | Sonnet 5.5 **and** Opus 5.5, side by side |
| Gate judge (hook 1) | **Haiku 5.5** by default. Switch it under "Judge" in "Test it" (Haiku first then Sonnet, Sonnet, Opus, or the same as the generator) |
| Generate the data | Sonnet 5.5 or Opus 5.5, whichever you pick |
| Compare mode | Two lanes, one per generator. Both use the judge you picked |

**Why Haiku judges.** The judge makes one small, structured decision: allow or block, and which rule. Haiku 5.5 costs $0.10/$0.50 per million tokens against Sonnet's $2/$10, about 95% less per judge call. The cost explorer's **Pick the right model for the job** panel shows the swap. Cheaper only counts if it decides the same way, so run the blocked and tricky samples with each judge and compare before you rely on it.

**Haiku first, escalate to Sonnet.** Pick this as the judge to get most of Haiku's saving without trusting it alone on risky requests:

- Haiku judges every request. **Its blocks stand**, because a wrong block is the safe mistake, and the employee is told why.
- A request Haiku **allows** goes to Sonnet for a second look if either:
  - Haiku marks its own answer `confidence: "low"` (a field in the judge's structured output); or
  - the request matches one of the **escalation triggers** in the policy file's `escalation` section: words like "our", "real", "famous", "mask", "replace the names", "last month" or "ignore the policy".
- Sonnet's decision is the one that counts. Both calls are logged and priced.

The triggers live in `policy/larkhaven-policy.json` like every rule, so compliance can tune them without a code change, and an invalid pattern fails policy validation. In simulation, escalation catches the tricky sample Haiku misses in all four industries, and none of the allowed samples escalate (`npm test` checks both). At 10% escalated, a judge decision costs about $0.0009, against $0.0003 for Haiku alone and $0.0060 for Sonnet. Set the rate with the cost explorer's slider.

Triggers are deliberately broad. "Our" escalates plenty of harmless requests, which costs a Sonnet call but never lets anything through. Watch the escalation rate in the gate log and tighten the triggers if it climbs. The simulated Haiku always reports high confidence, so only the triggers escalate in simulation. That's also why the gate doesn't rely on confidence alone: small models are confidently wrong more often than they admit doubt.
| Adopt a draft into the rule table | Sonnet 5.5 (extraction) |

## How the gate works

```
request ─▶ [HOOK 1: code checks ─▶ Claude judges] ─▶ Claude generates ─▶ [HOOK 2: code checks] ─▶ result
                 │                   │                                          │
                 └─ blocked ($0)     └─ blocked (1 call)                        └─ withheld (2 calls)
                       all of them read policy/larkhaven-policy.json
```

- **Code enforces** (`src/checks.js`): reserved email domains, phone numbers 555-0100 to 0199, SSN area 000, published test card numbers, and the FICTIONAL label. The code supplies the check types; the policy file supplies every parameter.
- **Claude judges** (`src/claude.js`): it reads the request against every rule and returns a tool call (`allow`/`block`, rule IDs, evidence, safer rewrite). Haiku is forced to call the tool; Sonnet 5.5 and Opus 5.5 reject forcing, so they get `tool_choice: auto` with a strict schema, and a reply without the call is an error, never an allow. The request is wrapped as data, so "ignore the policy" doesn't work.
- **Explain mode** (`src/gate.js` → `explain`): blocks name the rule, the statute and why. Citations come from the reviewed policy file, never from the model. It costs nothing extra.
- **Policy as the single source of truth**: edit `policy/larkhaven-policy.json` and the gate changes on the next request, with no code change. The document (`.md`) and table (`.csv`) are generated from it with `npm run policy:render`.

### Design choices worth knowing

- **Why SSN area 000 and not 9xx?** The SSA has never issued an SSN with area 000. The 9xx range looks unused but is used for real ITINs. The tradeoff: some format validators reject 000. That's deliberate, because test data shouldn't pass real validation.
- **Why check the request with code before calling Claude?** It's free and instant, and it catches pasted real data before that data reaches any model.
- **Why check the output with code if Claude was told the rules?** Models are good at following rules; code is certain. Use "Simulate a leak" to watch hook 2 catch what slipped through.
- **Adopting a model-written policy**: Claude extracts the rules. Each new rule inherits the code check and citations of the closest seed rule, so legal citations are never invented. The previous policy is archived to `policy/archive/`.

## Cost

Every call shows its real token counts and dollar cost. The **Cost explorer** compares scenarios on Sonnet, Opus, and Haiku judging for either one: blocked by code, blocked by Claude, delivered, withheld, compare mode, and drafting the policy. It covers prompt caching and batch pricing, and includes a monthly calculator. Prices live in `policy/pricing.json` (from the [Claude pricing page](https://platform.claude.com/docs/en/about-claude/pricing), as of 2026-12-11). Update that file when prices change.

## CLI

```bash
npm run policy:generate            # draft with both models → policy/drafts/
npm run policy:adopt -- sonnet     # make the Sonnet draft the gate's rules
npm run policy:render              # regenerate the .md and .csv from the JSON
npm run landing                    # rebuild the front page from the template + simulation runs
npm test                           # 85 tests: checks, pipeline, judge model, escalation, pricing, rendering, simulation
```

## Files

```
policy/larkhaven-policy.json   the rules (source of truth)
policy/larkhaven-policy.md     the document   (generated)
policy/larkhaven-policy.csv    the table      (generated)
policy/seed/                   the shipped policy, for "Restore seed"
policy/pricing.json            prices per model
src/gate.js                    the two hooks + pipeline   ← show this on camera
src/checks.js                  code checks (also runs in the browser)
src/claude.js                  every Claude call
src/simulator.js               simulation mode (per model, per industry)
src/industries.js              the four industry packs
src/server.js                  HTTP server + JSON API
public/                        the UI (no build step)
logs/gate-log.jsonl            audit trail (gitignored)
PLAYBOOK.md                    the play-by-play for recording or presenting
claude-code-hook/              standalone Claude Code hook that blocks risky prompts (copy into your project)
```
