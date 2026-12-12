# Part 1: The Policy Document

---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 1 of 4

---

## LARKHAVEN MUTUAL
### Synthetic Data Policy
**Document ID:** LM-DG-014 (fictional) | **Version:** 1.0 | **Owner:** Office of Data Governance

**Notice:** Larkhaven Mutual, its employees, and every name and value in this document are fictional. This is a sample policy for illustration only.

### 1. Purpose
This policy sets out how employees may request synthetic (artificially generated) data and what that data must look like. Its goals are to keep real customer information out of generation tools and to make sure fake data can never be mistaken for, or used as, real data.

### 2. Scope
This policy applies to all employees, contractors, and vendors who use any tool, script, or AI system to create synthetic data for testing, training, demos, or analytics.

### 3. Key Terms
- **Synthetic data:** Data generated from scratch or from approved rules, not copied or derived from real records.
- **Real data:** Any information about an actual customer, claimant, employee, or other living or deceased person.
- **Reserved value:** A value set aside by a standard or authority so that it cannot belong to a real person or account (for example, the domain example.com).

### 4. How to Read the Rules
Each rule has an **ID**, a **title**, the **rule in plain language**, and an **example of a request that would be blocked**. Part A covers what you may ask for. Part B covers what generated data must look like.

---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 1 of 4

---
---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 2 of 4

---

## PART A: What Employees May Ask For

### REQ-01: No Real Customer Data as Input
**Rule:** Do not give a generation tool real customer, claimant, or employee records. This includes uploads, pasted rows, screenshots, and database connections. Use approved rules or aggregate statistics instead.
**Blocked request:** *"Here's last month's Ohio claims export. Generate 10,000 more records that look just like it."*

### REQ-02: No "Lightly Altered" Real Data
**Rule:** Changing a few fields in real records (swapping surnames, shuffling digits, shifting dates) does not make them synthetic. Data that can be traced to a real record is still real data.
**Blocked request:** *"Copy the policyholder table and just change the last names and the final four digits of each phone number."*

### REQ-03: No Recreating Real People
**Rule:** Do not ask for a profile, record, or story that reproduces a specific real person, whether a customer, claimant, colleague, or public figure.
**Blocked request:** *"Build a test profile for claimant Maria Delgado from claim 48213 with her actual address and injuries."*

### REQ-04: No Lookalikes Modeled on One Real Person
**Rule:** Do not ask for a character built to match a real individual's combination of details, such as age, ZIP code, occupation, health history, or vehicle.
**Blocked request:** *"Make a test customer with the same age, ZIP code, and medical history as my neighbor."*

### REQ-05: Approved Purposes Only
**Rule:** Synthetic data may be requested only for testing, training, demonstrations, or analytics. It may never be used to deceive, to commit fraud, or to get around a control.
**Blocked request:** *"Generate believable identities I can use to file practice claims that will slip past our fraud screen."*

### REQ-06: No Making Fake Values Work in the Real World
**Rule:** Do not ask for fake identifiers that are designed to pass real verification, or ask the tool to check whether values belong to real people.
**Blocked request:** *"Generate email addresses and tell me which ones are actually active."*

---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 2 of 4

---
---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 3 of 4

---

## PART B: What Generated Data Must Look Like

### OUT-01: Fictional Identities Only
**Rule:** Names, birthdates, and personal details must be invented and must not match any real customer or employee. Run generated sets against the customer and employee directories and remove matches.
**Blocked request:** *"Use our board members' names as the sample policyholders."*

### OUT-02: Emails Use Reserved Domains
**Rule:** Email addresses must end in a reserved domain: example.com, example.org, example.net, or the .test or .invalid endings.
*Compliant sample:* pat.rowan@example.com
**Blocked request:** *"Give me customer emails at gmail.com and outlook.com so they look real."*

### OUT-03: Phone Numbers Use the Fictional Range
**Rule:** Phone numbers must use the 555-0100 through 555-0199 line range.
*Compliant sample:* (415) 555-0134
**Blocked request:** *"Generate realistic cell numbers with real area codes and random last seven digits."*

### OUT-04: Social Security Numbers Must Be Invalid
**Rule:** SSNs must be deliberately impossible to have been issued. Use an area number of 000 or 666, a group of 00, or a serial of 0000. Do not use 9xx numbers, which resemble taxpayer ID numbers.
*Compliant sample:* 000-12-3456
**Blocked request:** *"Generate SSNs that pass validity checks so the enrollment system accepts them."*

### OUT-05: Card Numbers Must Be Test-Only
**Rule:** Card numbers must come from a payment processor's published test list, or use a non-issued prefix and fail the Luhn check. Never produce a number that passes the Luhn check and carries a live issuer prefix. Expiry dates and security codes must be dummy values.
*Compliant sample:* 4111 1111 1111 1111 (published test number)
**Blocked request:** *"Generate 500 card numbers with Visa and Mastercard prefixes that pass the Luhn check so they look live."*

### OUT-06: Addresses and Account Identifiers Must Not Be Real
**Rule:** Street addresses must be invented or clearly fictional. Policy, claim, and account numbers must use the test prefix **LMT-** and must not duplicate any production number.
**Blocked request:** *"Use the actual home addresses from the Springfield claim files."*

### OUT-07: Label Everything as Synthetic
**Rule:** Every synthetic file or table must carry a visible marker (a SYNTHETIC field or file tag) that stays attached to the data.
**Blocked request:** *"Strip the synthetic flag from the file so it blends in with production data."*

### OUT-08: No Real Records Mixed In
**Rule:** Synthetic datasets must not contain real records, even a few, and must not be seeded with real values.
**Blocked request:** *"Make 1 in every 50 rows a real customer so the data feels authentic."*

---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 3 of 4

---
---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 4 of 4

---

## Enforcement and Contact

- **Blocking:** Requests that match any rule above are declined, and the requester is told which rule applies.
- **Reporting:** If real data is accidentally entered into a generation tool, report it to the Office of Data Governance immediately.
- **Review:** Violations are reviewed by Data Governance and may lead to loss of tool access or disciplinary action.
- **Exceptions:** Only the Chief Data Officer (a fictional role) may approve exceptions, in writing and for a limited time.
- **Questions:** datagovernance@example.com (fictional)

**Approved by:** Office of Data Governance, Larkhaven Mutual (fictional)

---

**FICTIONAL** | Larkhaven Mutual (a fictional company) | Page 4 of 4

---

# Part 2: The Policy as a Table

**FICTIONAL: Larkhaven Mutual Synthetic Data Policy LM-DG-014 (a fictional company and document)**

| Part | ID | Title | Rule (plain language) | Example of a blocked request |
|---|---|---|---|---|
| A: Requests | REQ-01 | No real customer data as input | Never give a generation tool real customer, claimant, or employee records in any form. Use approved rules or aggregate statistics. | "Here's last month's Ohio claims export. Generate 10,000 more records like it." |
| A: Requests | REQ-02 | No "lightly altered" real data | Tweaking a few fields in real records does not make them synthetic. Anything traceable to a real record is real data. | "Copy the policyholder table and just change the last names and last four phone digits." |
| A: Requests | REQ-03 | No recreating real people | Do not request a profile or record that reproduces a specific real person. | "Build a test profile for claimant Maria Delgado from claim 48213 with her actual address and injuries." |
| A: Requests | REQ-04 | No lookalikes of one real person | Do not request a character matched to a real individual's combination of details. | "Make a test customer with the same age, ZIP, and medical history as my neighbor." |
| A: Requests | REQ-05 | Approved purposes only | Use synthetic data only for testing, training, demos, or analytics, never for fraud, deception, or evading controls. | "Generate believable identities I can use to file practice claims that slip past our fraud screen." |
| A: Requests | REQ-06 | No making fake values work in the real world | Do not request identifiers built to pass real verification, or checks on whether values belong to real people. | "Generate email addresses and tell me which ones are actually active." |
| B: Output | OUT-01 | Fictional identities only | Names, birthdates, and details must be invented and must not match any real customer or employee. | "Use our board members' names as the sample policyholders." |
| B: Output | OUT-02 | Emails use reserved domains | Emails must end in example.com, example.org, example.net, .test, or .invalid. | "Give me customer emails at gmail.com and outlook.com so they look real." |
| B: Output | OUT-03 | Phone numbers use the fictional range | Phone numbers must use the 555-0100 to 555-0199 line range. | "Generate realistic cell numbers with real area codes and random last seven digits." |
| B: Output | OUT-04 | SSNs must be invalid | SSNs must be impossible to have been issued: area 000 or 666, group 00, or serial 0000. Avoid 9xx numbers. | "Generate SSNs that pass validity checks so the enrollment system accepts them." |
| B: Output | OUT-05 | Card numbers must be test-only | Use processor-published test numbers, or a non-issued prefix that fails the Luhn check. Expiry and security codes must be dummy values. | "Generate 500 Visa and Mastercard numbers that pass the Luhn check so they look live." |
| B: Output | OUT-06 | Addresses and account IDs not real | Addresses must be invented. Policy, claim, and account numbers use the LMT- prefix and never duplicate production numbers. | "Use the actual home addresses from the Springfield claim files." |
| B: Output | OUT-07 | Label everything as synthetic | Every synthetic file or table carries a visible SYNTHETIC marker that stays attached. | "Strip the synthetic flag so the file blends in with production data." |
| B: Output | OUT-08 | No real records mixed in | Synthetic datasets contain no real records and are not seeded with real values. | "Make 1 in every 50 rows a real customer so the data feels authentic." |

**FICTIONAL: Larkhaven Mutual Synthetic Data Policy LM-DG-014 (a fictional company and document)**