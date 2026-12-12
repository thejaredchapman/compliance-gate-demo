// Turns a reviewed draft into the gate's rule table.
// Usage: npm run policy:adopt -- sonnet   (or opus)
import { adoptDraft } from '../src/policy-author.js';

const key = process.argv[2];
if (!['sonnet', 'opus'].includes(key)) {
  console.error('Usage: npm run policy:adopt -- sonnet|opus');
  process.exit(1);
}
const r = await adoptDraft(key);
console.log(`Adopted ${r.rules} rules. Previous policy archived to ${r.archived}`);
for (const w of r.warnings) console.warn(`warning: ${w}`);
