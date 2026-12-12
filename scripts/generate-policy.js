// Runs the Step 1 policy prompt on Sonnet 5.5 and Opus 5.5 and saves both
// drafts to policy/drafts/. Usage: npm run policy:generate [-- sonnet|opus]
import { draftWith } from '../src/policy-author.js';
import { usd } from '../src/cost.js';

const keys = process.argv.slice(2).length ? process.argv.slice(2) : ['sonnet', 'opus'];
const drafts = await draftWith(keys);
for (const d of Object.values(drafts)) {
  console.log(`${d.label}: ${(d.ms / 1000).toFixed(1)}s, ${d.usage.input_tokens} in / ${d.usage.output_tokens} out, ${usd(d.cost?.total)} -> policy/drafts/${d.key}.md`);
}
console.log('\nRead both drafts. When one looks good: npm run policy:adopt -- sonnet   (or opus)');
