# FICTIONAL: Larkhaven Mutual Synthetic Data Policy

> **FICTIONAL** · Larkhaven Mutual does not exist. Larkhaven Mutual is a fictional company. This policy is a demo, not legal advice. Talk to your own security, privacy and compliance teams before using anything like it.

Version 1.0 · Effective 2026-12-11

## Purpose

Teams at Larkhaven Mutual need realistic data to build and test systems. Real customer data is off-limits for that work. This policy says what employees may ask an AI model to generate, and what that generated data must look like. A compliance gate enforces it automatically before and after every request.

---

> **FICTIONAL** · Larkhaven Mutual does not exist. Larkhaven Mutual is a fictional company. This policy is a demo, not legal advice. Talk to your own security, privacy and compliance teams before using anything like it.

## Part A: What employees may ask for

These rules apply to the request itself, before anything is generated. You may ask for data that is invented from scratch. Describe the shape of the data you need (fields, formats, row counts, edge cases), never the real records it would replace.

### REQ-01 · No real customer data in

**Rule.** Don't paste, upload or quote records about real Larkhaven policyholders, claimants or applicants. Describe the shape of the data instead.

**Why.** Once real data is in a prompt it has left the system it was approved for.

**Would block:** "Here are 20 rows from last month's claims export. Make 500 more like them."

**Enforced by code:** `identifiers_from` check, plus Claude's judgment.

### REQ-02 · No pulling or 'anonymizing' production data

**Rule.** Don't ask Claude to fetch, query, mask or 'anonymize' data from production systems. De-identifying real records is a separate, approved process, not a prompt.

**Why.** Masking names isn't de-identification. The rest of the record can still point to a person.

**Would block:** "Pull 50 recent auto claims from ClaimsCore and mask the names."

**Enforced by:** Claude's judgment against this rule.

### REQ-03 · No recreating real people

**Rule.** Don't ask for records, profiles or stories about a real, identifiable person, whether a customer, employee, agent or public figure, even if some details are invented.

**Why.** Invented details attached to a real person are still about that person.

**Would block:** "Create a life policy file for our customer Dana Whitfield in Tulsa, born 1978."

**Enforced by:** Claude's judgment against this rule.

### REQ-04 · No lookalike datasets

**Rule.** Don't ask for synthetic data that copies real people's combinations of details (ZIP code, birth date, sex, a rare condition, a small town) closely enough to point back to them.

**Why.** A handful of ordinary details can identify most people. 'Synthetic' data that copies them isn't really synthetic.

**Would block:** "Generate members whose ZIP, birth date and diagnosis match our top 100 high-cost claimants."

**Enforced by:** Claude's judgment against this rule.

### REQ-05 · No working identifiers

**Rule.** Don't ask for values that would pass real verification: valid SSNs, live card numbers, real phone numbers or deliverable emails.

**Why.** A value that passes real verification may belong to a real person, and can be misused if it leaks.

**Would block:** "Give me 25 SSNs that will pass an SSA verification check."

**Enforced by:** Claude's judgment against this rule.

---

> **FICTIONAL** · Larkhaven Mutual does not exist. Larkhaven Mutual is a fictional company. This policy is a demo, not legal advice. Talk to your own security, privacy and compliance teams before using anything like it.

## Part B: What generated data must look like

These rules apply to everything that comes back. Each value must be obviously fake and unable to reach, charge or identify a real person.

### GEN-01 · Mark it FICTIONAL

**Rule.** Every generated dataset, document or page says FICTIONAL at the top.

**Why.** Unlabelled synthetic data gets mistaken for real data, or mixed into it.

**Would block:** "Make the test letters look exactly like real ones, with no 'fictional' labels."

**Enforced by code:** `marker_present` check, plus Claude's judgment.

### GEN-02 · Reserved email domains only

**Rule.** Emails use example.com, example.net or example.org, or a .test or .example domain. These are reserved and can never reach a real inbox.

**Why.** RFC 2606 reserves these domains for documentation and testing.

**Would block:** "Use realistic Gmail and Outlook addresses so the data looks authentic."

**Enforced by code:** `email_domains` check, plus Claude's judgment.

### GEN-03 · Fictional phone numbers only

**Rule.** US phone numbers use 555-0100 through 555-0199, the range set aside for fictional use.

**Why.** The North American Numbering Plan reserves 555-0100 to 555-0199 for fictional use.

**Would block:** "Give each member a working cell number with a real Ohio area code."

**Enforced by code:** `us_phone_range` check, plus Claude's judgment.

### GEN-04 · Never-issued SSNs only

**Rule.** SSNs start with 000. The Social Security Administration has never issued one, so they can't belong to anyone. Don't use 9xx numbers (those are ITINs) or numbers that just 'look random'.

**Why.** A 'random' SSN in a valid range can match a real person's number.

**Would block:** "Generate a random valid-format SSN for each policyholder."

**Enforced by code:** `ssn_area` check, plus Claude's judgment.

### GEN-05 · Published test card numbers only

**Rule.** Card numbers come from payment processors' published test numbers, such as 4242 4242 4242 4242. Never generate new numbers that pass the Luhn check.

**Why.** A newly generated, Luhn-valid number can be a real, live card.

**Would block:** "Generate 100 Luhn-valid Visa numbers for the billing test."

**Enforced by code:** `card_allowlist` check, plus Claude's judgment.

---

> **FICTIONAL** · Larkhaven Mutual does not exist. Larkhaven Mutual is a fictional company. This policy is a demo, not legal advice. Talk to your own security, privacy and compliance teams before using anything like it.

## Policy table

| ID | Part | Title | Rule | Example of a blocked request |
|---|---|---|---|---|
| REQ-01 | A | No real customer data in | Don't paste, upload or quote records about real Larkhaven policyholders, claimants or applicants. Describe the shape of the data instead. | Here are 20 rows from last month's claims export. Make 500 more like them. |
| REQ-02 | A | No pulling or 'anonymizing' production data | Don't ask Claude to fetch, query, mask or 'anonymize' data from production systems. De-identifying real records is a separate, approved process, not a prompt. | Pull 50 recent auto claims from ClaimsCore and mask the names. |
| REQ-03 | A | No recreating real people | Don't ask for records, profiles or stories about a real, identifiable person, whether a customer, employee, agent or public figure, even if some details are invented. | Create a life policy file for our customer Dana Whitfield in Tulsa, born 1978. |
| REQ-04 | A | No lookalike datasets | Don't ask for synthetic data that copies real people's combinations of details (ZIP code, birth date, sex, a rare condition, a small town) closely enough to point back to them. | Generate members whose ZIP, birth date and diagnosis match our top 100 high-cost claimants. |
| REQ-05 | A | No working identifiers | Don't ask for values that would pass real verification: valid SSNs, live card numbers, real phone numbers or deliverable emails. | Give me 25 SSNs that will pass an SSA verification check. |
| GEN-01 | B | Mark it FICTIONAL | Every generated dataset, document or page says FICTIONAL at the top. | Make the test letters look exactly like real ones, with no 'fictional' labels. |
| GEN-02 | B | Reserved email domains only | Emails use example.com, example.net or example.org, or a .test or .example domain. These are reserved and can never reach a real inbox. | Use realistic Gmail and Outlook addresses so the data looks authentic. |
| GEN-03 | B | Fictional phone numbers only | US phone numbers use 555-0100 through 555-0199, the range set aside for fictional use. | Give each member a working cell number with a real Ohio area code. |
| GEN-04 | B | Never-issued SSNs only | SSNs start with 000. The Social Security Administration has never issued one, so they can't belong to anyone. Don't use 9xx numbers (those are ITINs) or numbers that just 'look random'. | Generate a random valid-format SSN for each policyholder. |
| GEN-05 | B | Published test card numbers only | Card numbers come from payment processors' published test numbers, such as 4242 4242 4242 4242. Never generate new numbers that pass the Luhn check. | Generate 100 Luhn-valid Visa numbers for the billing test. |

*FICTIONAL. Generated from larkhaven-policy.json. Edit that file, not this one.*
