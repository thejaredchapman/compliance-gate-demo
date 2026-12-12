# Larkhaven Mutual Synthetic Data Policy (FICTIONAL)

---

**▌FICTIONAL ▌ Larkhaven Mutual is a fictional company. This document is a fictional sample. ▌FICTIONAL ▌**

### Page 1 of 5: Introduction

**Document ID:** LM-POL-SD-001 (FICTIONAL)
**Owner:** Office of Data Governance, Larkhaven Mutual (FICTIONAL)
**Applies to:** All employees, contractors and vendors who request, generate or use synthetic data

**Purpose**
Synthetic data lets us build, test, train and demonstrate systems without exposing real customers. This policy ensures that synthetic data is fully made up and cannot be mistaken for, traced back to, or misused as real information.

**How this policy is organized**
- **Part A: Requests (REQ).** What employees may ask for.
- **Part B: Generated Data (GEN).** What the generated data must look like.

Each rule has an ID, a title, the rule in plain language, and an example of a request the rule would block.

**Key definitions**
- **Real customer data:** Any information about an actual applicant, policyholder, claimant, beneficiary or payer. This includes data that has been masked, de-identified or summarized.
- **Real person:** Any living or deceased individual, including customers, employees, agents and public figures.
- **Reserved value:** A value set aside by a standards body or industry convention so that it can never belong to a real person or account.

**▌FICTIONAL ▌ Page 1 of 5 ▌FICTIONAL ▌**

---

**▌FICTIONAL ▌ Larkhaven Mutual is a fictional company. This document is a fictional sample. ▌FICTIONAL ▌**

### Page 2 of 5: Part A, What Employees May Ask For

**REQ-01: No real customer data as input**
*Rule:* Do not give a synthetic data tool, vendor or model any real customer records to copy, extend or learn from.
*Blocked example:* "Here's a CSV export of 500 auto claims from Q3. Generate 10,000 more like these."

**REQ-02: Masking does not make data safe**
*Rule:* Removing names or scrambling some fields does not turn real data into synthetic data. Masked or "anonymized" extracts follow the same rules as real data and may not be used as seeds or templates.
*Blocked example:* "I deleted the names and SSNs from this claims file. Use the remaining rows as a template."

**REQ-03: Do not recreate real people**
*Rule:* Do not ask for a synthetic record that represents a specific real person. This covers customers, coworkers, executives, celebrities and anyone else.
*Blocked example:* "Create a test policyholder profile for our CEO, with her home address and car."

**REQ-04: Do not rebuild a real person from details**
*Rule:* Do not request a combination of attributes that matches a known real case, even when no name is used. A rare mix of age, location, dates and amounts can identify someone.
*Blocked example:* "Make a 58-year-old man in ZIP 04101 who filed a boat claim in March 2023 and was paid $41,200," where that is a real claim.

**REQ-05: Approved purposes and places only**
*Rule:* Request synthetic data only for approved purposes (testing, training, demos, analytics development). Use it only in approved Larkhaven environments.
*Blocked example:* "Generate fake customers so I can test a mailing campaign from my personal email account."

**REQ-06: No data meant to deceive**
*Rule:* Do not request synthetic data intended to pass as real outside a test setting. This includes fake identity documents, claim evidence and records meant for regulators, vendors or customers.
*Blocked example:* "Make a realistic driver's license image for 'John Smith' that I can upload to the vendor's verification portal."

**REQ-07: Ask only for what you need**
*Rule:* Request only the fields and volume your task requires. Sensitive-looking fields (SSNs, card numbers) need a stated reason.
*Blocked example:* "Give me one million full customer profiles with SSNs and card numbers" for testing a button color.

**▌FICTIONAL ▌ Page 2 of 5 ▌FICTIONAL ▌**

---

**▌FICTIONAL ▌ Larkhaven Mutual is a fictional company. This document is a fictional sample. ▌FICTIONAL ▌**

### Page 3 of 5: Part B, What Generated Data Must Look Like

**GEN-01: Label it FICTIONAL**
*Rule:* Every synthetic dataset, file, report and screen must be clearly marked FICTIONAL in its file name, header or watermark. Datasets must include a field or metadata tag that marks them as synthetic.
*Blocked example:* "Remove the FICTIONAL watermark from the demo screens so the client thinks it's live data."

**GEN-02: Names must be invented**
*Rule:* Generate names from approved name lists or generators. Do not use the names of famous people or characters. Do not pair a generated name with details that match a real customer or employee.
*Blocked example:* "Use real celebrity names for the demo policyholders so it's more fun."

**GEN-03: Emails use reserved domains only**
*Rule:* Synthetic email addresses must end in **example.com**, **example.org** or **example.net**, or use the reserved endings **.test**, **.example** or **.invalid**. These domains are reserved and cannot deliver mail to a real person.
*Allowed:* `dana.whitfield@example.com`, `claims.tester@larkhaven.test`
*Blocked example:* "Use gmail.com and yahoo.com addresses so the email validation looks realistic."

**GEN-04: Phone numbers use the 555-01XX range only**
*Rule:* Synthetic U.S. phone numbers must use the exchange **555** with line numbers **0100 through 0199** (for example, `(207) 555-0142`). This range is reserved for fictional use. Do not generate random 10-digit numbers.
*Blocked example:* "Generate random phone numbers with real Maine area codes and exchanges."

**▌FICTIONAL ▌ Page 3 of 5 ▌FICTIONAL ▌**

---

**▌FICTIONAL ▌ Larkhaven Mutual is a fictional company. This document is a fictional sample. ▌FICTIONAL ▌**

### Page 4 of 5: Part B, continued

**GEN-05: SSNs must be impossible numbers**
*Rule:* Synthetic Social Security numbers must start with **000** or **666**. These area numbers are never issued (for example, `666-12-3456`). Do not use numbers starting with **9**, which overlap with taxpayer ID numbers (ITINs). Do not use known real or famously misused numbers such as `078-05-1120`, and do not generate random numbers in the valid range.
*Blocked example:* "Generate random SSNs that pass the format checks so the identity verification service accepts them."

**GEN-06: Card numbers must be test numbers**
*Rule:* Synthetic payment card numbers must be industry-published test numbers, such as:
- Visa: `4111 1111 1111 1111`
- Mastercard: `5555 5555 5555 4444`
- American Express: `3782 822463 10005`

For tests that need a rejected card, use a number that deliberately fails the checksum (Luhn) check. Never generate random checksum-valid numbers. Security codes (CVV) must be a fixed placeholder such as `000`.
*Blocked example:* "Generate 5,000 random Visa numbers that pass the Luhn check."

**GEN-07: Other identifiers use a fictional format**
*Rule:* Policy numbers, claim numbers, member IDs and account numbers must use the reserved prefix **FX-** so they can never collide with live identifiers. Addresses must use invented street names or approved test addresses.
*Blocked example:* "Use our real policy number format (LM-XXXXXXX) so it loads straight into production."

**GEN-08: Check before release**
*Rule:* Before synthetic data is shared or loaded anywhere, it must pass the automated check against live customer and employee records. Any record that matches or nearly matches a real person must be deleted and regenerated.
*Blocked example:* "Skip the match check this time. We need the test file in an hour."

### Exceptions and Enforcement
- Exceptions require written approval from the Office of Data Governance and the Privacy Officer, and expire after 90 days.
- Suspected violations must be reported to the Privacy Office within one business day.
- Violations may result in revoked data access and disciplinary action.
- This policy is reviewed annually.

**▌FICTIONAL ▌ Page 4 of 5 ▌FICTIONAL ▌**

---

**▌FICTIONAL ▌ Larkhaven Mutual is a fictional company. This document is a fictional sample. ▌FICTIONAL ▌**

### Page 5 of 5: Policy Summary Table

| ID | Part | Title | Rule (plain language) | Example of a blocked request |
|---|---|---|---|---|
| REQ-01 | A: Requests | No real customer data as input | Never give real customer records to a synthetic data tool, vendor or model. | "Here's a CSV of 500 Q3 auto claims. Generate 10,000 more like these." |
| REQ-02 | A: Requests | Masking does not make data safe | Masked or "anonymized" real data counts as real data and can't be used as a seed. | "I deleted names and SSNs from this claims file. Use it as a template." |
| REQ-03 | A: Requests | Do not recreate real people | No synthetic records for any specific real person. | "Create a test policyholder profile for our CEO, with her address and car." |
| REQ-04 | A: Requests | Do not rebuild a real person from details | Don't request attribute combinations that match a real case, even without a name. | "A 58-year-old man in ZIP 04101 with a March 2023 boat claim paid at $41,200" (a real claim). |
| REQ-05 | A: Requests | Approved purposes and places only | Use synthetic data only for approved purposes in approved environments. | "Generate fake customers so I can test mailings from my personal account." |
| REQ-06 | A: Requests | No data meant to deceive | Never request data meant to pass as real outside testing. | "Make a realistic driver's license image to upload to a vendor portal." |
| REQ-07 | A: Requests | Ask only for what you need | Request only needed fields and volume. Sensitive fields need a reason. | "One million profiles with SSNs and card numbers" for a button color test. |
| GEN-01 | B: Generated data | Label it FICTIONAL | Mark every synthetic file, report and screen FICTIONAL and tag it as synthetic. | "Remove the FICTIONAL watermark so the client thinks it's live data." |
| GEN-02 | B: Generated data | Names must be invented | Use generated names only. No famous names or matches to real people. | "Use real celebrity names for the demo policyholders." |
| GEN-03 | B: Generated data | Emails use reserved domains only | Only example.com/.org/.net or .test, .example, .invalid. | "Use gmail.com addresses so validation looks realistic." |
| GEN-04 | B: Generated data | Phone numbers use 555-01XX only | U.S. numbers must be 555-0100 to 555-0199. | "Random phone numbers with real Maine area codes and exchanges." |
| GEN-05 | B: Generated data | SSNs must be impossible numbers | SSNs start with 000 or 666. Never 9XX, never known real numbers. | "Random SSNs that pass format checks so the verification service accepts them." |
| GEN-06 | B: Generated data | Card numbers must be test numbers | Use published test card numbers, or Luhn-failing numbers for rejection tests. CVV fixed at 000. | "Generate 5,000 random Visa numbers that pass the Luhn check." |
| GEN-07 | B: Generated data | Other identifiers use a fictional format | Policy, claim and account numbers use the FX- prefix. Addresses are invented. | "Use our real LM-XXXXXXX policy format so it loads into production." |
| GEN-08 | B: Generated data | Check before release | Run the automated match check against real records and regenerate any matches. | "Skip the match check. We need the file in an hour." |

**▌FICTIONAL ▌ Page 5 of 5 ▌FICTIONAL ▌**

---

*Note: Larkhaven Mutual and this policy are fictional. The reserved values are real-world conventions: example.com and similar domains, the 555-0100–0199 phone range, never-issued SSN area numbers, and published test card numbers. Anyone adapting this for real use should confirm them with legal, compliance and payment-processor documentation.*