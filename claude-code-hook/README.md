# Claude Code compliance hook

A `UserPromptSubmit` hook that checks each prompt against the rules in `.claude/rules.md` and blocks a match before it reaches the model, naming the rule and a safer alternative. It is the standalone starter from [the article](https://www.thejaredchapman.com/compliance-hooks.html).

## Install

1. Copy the `.claude` and `data` folders into your project. If your project already has `.claude/settings.json`, don't overwrite it: add the `UserPromptSubmit` entry to it instead.
2. Restart Claude Code.

It needs `python3` on your PATH.

## Add a rule

Add a block to `.claude/rules.md`:

```
## ID-01: The rule in plain language
pattern: a Python regular expression (matched ignoring case)
safer: What to do instead.
```

Then try a prompt that should be blocked. A malformed rule (a missing line or an invalid regex) makes the hook error, and Claude Code lets the prompt through when that happens.

## The log

Blocks are recorded in `.claude/logs/blocked.jsonl`, which the hook keeps out of git.

- **Kept:** time, login name, rule ID.
- **Never kept:** the prompt.

## Caveat

A hook is a guardrail, not a vault. Blocked prompts can still show up in local session transcripts, and patterns only catch what they match. Don't paste real data to test it.

## Rolling it out company-wide

Anyone can delete a project hook. To enforce the rules on every project, install it as an [organization-managed hook](managed/README.md).

## Test

```bash
python3 test_hook.py
```
