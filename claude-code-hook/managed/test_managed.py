"""Run: python3 claude-code-hook/managed/test_managed.py"""
import json, os, subprocess, sys, tempfile, unittest

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "compliance_check.py")


class ManagedHookTest(unittest.TestCase):
    def test_managed_hook(self):
        with tempfile.TemporaryDirectory() as home, tempfile.TemporaryDirectory() as project:
            # An empty project rule file: any block must come from the managed rules.
            os.makedirs(os.path.join(project, ".claude"))
            open(os.path.join(project, ".claude", "rules.md"), "w").close()

            def run(prompt):
                return subprocess.run(
                    [sys.executable, HOOK], input=json.dumps({"prompt": prompt}),
                    capture_output=True, text=True,
                    env={**os.environ, "HOME": home, "CLAUDE_PROJECT_DIR": project})

            for prompt, rule in [
                ("my SSN is 123-45-6789", "SSN-01"),
                ("analyze customer_export.csv", "DATA-02"),
            ]:
                result = run(prompt)
                self.assertEqual(result.returncode, 0, result.stderr)
                output = json.loads(result.stdout)
                self.assertEqual(output["decision"], "block")
                self.assertIn(f"Blocked by {rule}:", output["reason"])

            allowed = run("make 20 synthetic customer records")
            self.assertEqual((allowed.returncode, allowed.stdout), (0, ""), allowed.stderr)

            with open(os.path.join(home, ".claude", "logs", "compliance", "blocked.jsonl")) as f:
                log = f.read()
            entries = [json.loads(line) for line in log.splitlines()]
            self.assertEqual([e["rule"] for e in entries], ["SSN-01", "DATA-02"])
            for entry in entries:
                self.assertEqual(set(entry), {"time", "user", "rule"})
            for secret in ("6789", "customer_export", "analyze"):
                self.assertNotIn(secret, log)


if __name__ == "__main__":
    unittest.main()
