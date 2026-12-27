import getpass, json, os, re, sys
from datetime import datetime, timezone

prompt = json.load(sys.stdin).get("prompt", "")
claude_dir = os.path.join(os.environ.get("CLAUDE_PROJECT_DIR", "."), ".claude")

# Each rule: "## ID: plain-language rule", then "pattern:" and "safer:" lines
for block in open(os.path.join(claude_dir, "rules.md")).read().split("## ")[1:]:
    title, *lines = block.strip().splitlines()
    fields = dict(l.split(":", 1) for l in lines if ":" in l)
    if re.search(fields["pattern"].strip(), prompt, re.IGNORECASE):
        # Log which rule fired and who hit it, never the prompt itself.
        # A logging failure must never stop the block below.
        try:
            log_dir = os.path.join(claude_dir, "logs")
            os.makedirs(log_dir, exist_ok=True)
            ignore = os.path.join(log_dir, ".gitignore")
            if not os.path.exists(ignore):
                with open(ignore, "w") as f:
                    f.write("*\n")  # keeps this folder out of git
            with open(os.path.join(log_dir, "blocked.jsonl"), "a",
                      opener=lambda p, f: os.open(p, f, 0o600)) as log:
                log.write(json.dumps({
                    "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "user": getpass.getuser(),
                    "rule": title.split(":")[0],
                }) + "\n")
        except (OSError, KeyError) as error:
            print(f"compliance log failed: {error}", file=sys.stderr)
        print(json.dumps({
            "decision": "block",
            "reason": f"Blocked by {title}. {fields['safer'].strip()}",
            "hookSpecificOutput": {
                "hookEventName": "UserPromptSubmit",
                "suppressOriginalPrompt": True,
            },
        }))
        sys.exit(0)
# No rule matched: print nothing and let the prompt through
