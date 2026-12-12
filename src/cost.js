// Turns the token usage Claude reports into dollars, using policy/pricing.json.
// Works in Node and in the browser (the cost explorer imports it too).

export function callCost(pricing, modelId, usage) {
  const base = pricing.per_million[modelId];
  if (!base || !usage) return null;
  // Some models charge more per token once a prompt passes a length threshold.
  // The threshold counts all input, cached or not, and applies per request.
  const promptTokens = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
  const p = base.long_prompt && promptTokens > base.long_prompt.over_input_tokens ? base.long_prompt : base;
  const parts = {
    input: ((usage.input_tokens ?? 0) * p.input) / 1e6,
    output: ((usage.output_tokens ?? 0) * p.output) / 1e6,
    cache_write: ((usage.cache_creation_input_tokens ?? 0) * p.cache_write_5m) / 1e6,
    cache_read: ((usage.cache_read_input_tokens ?? 0) * p.cache_read) / 1e6,
  };
  return { ...parts, total: parts.input + parts.output + parts.cache_write + parts.cache_read };
}

export const usd = (n) => {
  if (n == null) return '—';
  if (n === 0) return '$0.00';
  if (n < 0.0001) return `$${n.toFixed(6)}`;
  return `$${n.toFixed(n < 1 ? 4 : 2)}`;
};

// Default token estimates for one call of each kind, used until real runs
// replace them with measured averages. Rough by design: the explorer shows
// which numbers are estimated and which are measured.
export const DEFAULT_ESTIMATES = {
  judge: { input_tokens: 1900, output_tokens: 220 },
  generate_base: { input_tokens: 650, output_tokens: 120 },
  generate_per_row: { output_tokens: 48 },
  draft_policy: { input_tokens: 120, output_tokens: 3200 },
  adopt_policy: { input_tokens: 4200, output_tokens: 2600 },
};

export function generateEstimate(est, rows) {
  return {
    input_tokens: est.generate_base.input_tokens,
    output_tokens: est.generate_base.output_tokens + rows * est.generate_per_row.output_tokens,
  };
}

// With caching on, the judge's fixed prefix (system prompt + tools) is read
// from cache on every call after the first. Only works once that prefix is
// at least the model's minimum cacheable length.
export function cachedJudgeUsage(judge, requestTokens = 60) {
  return {
    input_tokens: requestTokens,
    cache_read_input_tokens: Math.max(0, judge.input_tokens - requestTokens),
    output_tokens: judge.output_tokens,
  };
}
