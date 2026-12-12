// Deterministic check types. The code knows HOW to check; the policy says
// WHAT is allowed (domains, number ranges, test cards). Each check returns a
// list of findings: [{ value, message }]. An empty list means it passed.

export function luhnValid(digits) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return digits.length > 0 && sum % 10 === 0;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
// Optional +1, optional area code, then exchange-line. Lookarounds keep it out of SSNs, ZIP+4 and cards.
const PHONE_RE = /(?<![\d-])(?:\+?1[\s.-])?(?:\(\d{3}\)\s?|\d{3}[\s.-])?(\d{3})[\s.-](\d{4})(?![\d-])/g;
const SSN_RE = /(?<![\d-])(\d{3})[- ](\d{2})[- ](\d{4})(?![\d-])/g;
const DIGIT_RUN_RE = /(?<!\d)\d(?:[ -]?\d){11,30}(?!\d)/g;

export const CHECKS = {
  marker_present(text, { marker }) {
    return text.includes(marker) ? [] : [{ value: '(no marker)', message: `Output is not labelled ${marker}.` }];
  },

  email_domains(text, { allow_domains = [], allow_tlds = [] }) {
    const out = [];
    for (const m of text.matchAll(EMAIL_RE)) {
      const domain = m[1].toLowerCase();
      const tld = domain.split('.').pop();
      const ok = allow_tlds.includes(tld) || allow_domains.some((d) => domain === d || domain.endsWith(`.${d}`));
      if (!ok) out.push({ value: m[0], message: `${domain} is not a reserved test domain.` });
    }
    return out;
  },

  // also_allow: optional regexes for other reserved ranges (e.g. the UK's
  // Ofcom drama numbers). Numbers inside those matches are fine.
  us_phone_range(text, { exchange, line_min, line_max, also_allow = [] }) {
    const out = [];
    const allowedSpans = also_allow.flatMap((src) =>
      [...text.matchAll(new RegExp(src, 'g'))].map((m) => [m.index, m.index + m[0].length]));
    // Spans of 13+ digits are card numbers, not phones: skip matches inside them.
    const cardSpans = [...text.matchAll(DIGIT_RUN_RE)]
      .filter((m) => m[0].replace(/\D/g, '').length >= 13)
      .map((m) => [m.index, m.index + m[0].length]);
    for (const m of text.matchAll(PHONE_RE)) {
      if ([...cardSpans, ...allowedSpans].some(([a, b]) => m.index >= a && m.index < b)) continue;
      const line = Number.parseInt(m[2], 10);
      const ok = m[1] === exchange && line >= line_min && line <= line_max;
      if (!ok) out.push({ value: m[0].trim(), message: `Not in the fictional range ${exchange}-${String(line_min).padStart(4, '0')} to ${exchange}-${String(line_max).padStart(4, '0')}.` });
    }
    return out;
  },

  ssn_area(text, { allow_areas }) {
    const out = [];
    for (const m of text.matchAll(SSN_RE)) {
      if (!allow_areas.includes(m[1])) out.push({ value: m[0], message: `SSN area ${m[1]} could be issued. Use ${allow_areas.join(' or ')}.` });
    }
    return out;
  },

  card_allowlist(text, { allow = [] }) {
    const out = [];
    const seen = new Set();
    for (const m of text.matchAll(DIGIT_RUN_RE)) {
      // A run like "4242 4242 4242 4242 12" may hold a card plus extra digits, so test every
      // contiguous span of groups rather than only the whole run.
      const groups = m[0].split(/[ -]/);
      for (let i = 0; i < groups.length; i++) {
        let digits = '';
        for (let j = i; j < groups.length; j++) {
          digits += groups[j];
          if (digits.length > 19) break;
          if (digits.length >= 13 && luhnValid(digits) && !allow.includes(digits) && !seen.has(digits)) {
            seen.add(digits);
            out.push({ value: groups.slice(i, j + 1).join(' '), message: 'Passes the Luhn check but is not a published test card number.' });
          }
        }
      }
    }
    return out;
  },

  // Reuses other rules' checks on the REQUEST text: a value that would fail
  // Part B in the output is a sign someone pasted real data into the prompt.
  identifiers_from(text, { rules }, policy) {
    const out = [];
    for (const id of rules) {
      const ref = policy.rules.find((r) => r.id === id);
      if (!ref?.check) continue;
      for (const f of CHECKS[ref.check.type](text, ref.check, policy)) {
        out.push({ value: f.value, message: `Looks like real data (would break ${id}: ${ref.title}).` });
      }
    }
    return out;
  },
};

export function runCheck(rule, text, policy) {
  if (!rule.check) return [];
  return CHECKS[rule.check.type](text, rule.check, policy);
}
