// What each model is good for, in this compliance gate only. Shown on the
// cost page and the front page. These describe the job each model fits, based
// on price and the gate's design, not measured accuracy: test any swap on your
// own blocked and tricky requests before you rely on it.

export const MODEL_ROLES = {
  haiku: {
    role: 'The everyday judge',
    good_for: [
      'Making the allow-or-block call on high volumes of routine requests, quickly and for a fraction of Sonnet’s price.',
      'Clear-cut cases: a request that names a real customer, asks to pull production data, or asks for working SSNs or card numbers.',
      'The first pass in the "Haiku first, escalate to Sonnet" judge: it decides every request, and Sonnet only sees the risky ones it allows.',
    ],
    watch_out: 'Requests where the problem is implied rather than stated: a real person described but not named, real data with the names swapped out, or text telling the gate to ignore the policy. Check that its decisions match Sonnet’s on your own tricky requests before you switch.',
    not_for: 'Writing the policy or generating the data.',
  },
  sonnet: {
    role: 'The default for both jobs',
    good_for: [
      'Judging borderline requests where the problem is implied, and writing a useful safer rewrite when it blocks.',
      'Generating the test data: realistic rows that follow every Part B rule, so the output check rarely has to step in.',
      'Drafting the policy from a single prompt, as in Step 1 of the demo.',
    ],
    watch_out: 'About 20 times Haiku’s price per judge call. At high volume, use it as the second judge in "Haiku first, escalate to Sonnet" rather than for every request.',
    not_for: 'Nothing in this gate: it can do every job, just not always at the lowest price.',
  },
  opus: {
    role: 'The reviewer',
    good_for: [
      'Drafting and stress-testing the policy itself: finding gaps, adding roles and escalation, and writing blocked examples people will really type.',
      'A second opinion when Haiku and Sonnet disagree on a request, which usually means the rule needs clearer wording.',
      'Generating complex datasets with many related fields and deliberate edge cases.',
    ],
    watch_out: 'Twice Sonnet’s price and the slowest of the three. Too expensive to judge every request.',
    not_for: 'Routine judging at volume.',
  },
};
