## SSN-01: Don't use real customer Social Security numbers
pattern: \b\d{3}-\d{2}-\d{4}\b
safer: Ask for realistic synthetic records instead.

## DATA-02: Don't send real customer exports to AI
pattern: customer[_ -]?(export|spreadsheet|list)
safer: Ask for a synthetic sample with the same columns instead.
