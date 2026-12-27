# Organization-managed compliance hook

## Why

A project hook can be deleted by anyone who can edit the project. A managed hook can't be removed or turned off from a developer's own settings; changing it takes admin rights on the machine.

## Install on a Mac

From this folder:

```bash
sudo sh install-macos.sh
```

It copies the hook and its rules to `/Library/Application Support/ClaudeCode/compliance-hook/`. If a `managed-settings.json` already exists there, the script leaves it alone and you add the `hooks` entry by hand.

## Other systems

There is no install script for these. Copy `compliance_check.py` and `rules.md` to an admin-only folder, then put `managed-settings.json` here, with the script path in it updated to match:

| System | Folder for `managed-settings.json` |
|---|---|
| Linux and WSL | `/etc/claude-code/` |
| Windows | `C:\Program Files\ClaudeCode\` |

Admins can also push settings from the claude.ai admin console ([server-managed settings](https://code.claude.com/docs/en/server-managed-settings)). Hooks delivered that way wait for each developer's approval, and the script still has to be on each machine.

## Check it

Run `/status` in Claude Code. **Setting sources** should show `Enterprise managed settings (file)`. Then try a prompt that should be blocked, such as `my SSN is 123-45-6789` (made up).

## Optional lockdown

`"allowManagedHooksOnly": true` in `managed-settings.json` makes only the organization's hooks run. It also switches off hooks teams wrote themselves, so choose it on purpose.

## Caveats

- **Server-managed settings win by default.** If your organization pushes any setting from the claude.ai admin console, Claude Code ignores this file-based `managed-settings.json`, hook included. Deliver the hook from the console instead, or see `managedSourcesBehavior` in the [managed settings docs](https://code.claude.com/docs/en/managed-settings).
- `python3` must be on every machine.
- If `python3` is missing, a rule is malformed or `rules.md` can't be read, Claude Code treats it as an error and **lets the prompt through**.
- If `python3` runs but the script isn't at the path in the settings, it exits with code 2, which **blocks every prompt**. Put the script on a machine before the settings that point to it.
- Logs stay on each machine, in `~/.claude/logs/compliance/blocked.jsonl`. Sending them to a central place is the next step.
- A hook is a guardrail, not a vault.

## Undo

If you added the hook entry to an existing `managed-settings.json` by hand, **remove that entry first**. Otherwise it points to a deleted script and every prompt is blocked. Then:

```bash
sudo sh uninstall-macos.sh
```
