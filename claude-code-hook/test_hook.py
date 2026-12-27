"""Run: python3 claude-code-hook/test_hook.py"""
import json, os, shutil, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))


class HookTest(unittest.TestCase):
    def test_hook(self):
        with tempfile.TemporaryDirectory() as tmp:
            project = os.path.join(tmp, "project")
            # Skip logs left by real use, so the line count below is exact.
            shutil.copytree(HERE, project, ignore=shutil.ignore_patterns("logs"))
            log_dir = os.path.join(project, ".claude", "logs")

            def run(prompt):
                return subprocess.run(
                    [sys.executable, os.path.join(project, ".claude", "hooks", "compliance_check.py")],
                    input=json.dumps({"prompt": prompt}), capture_output=True, text=True,
                    env={**os.environ, "CLAUDE_PROJECT_DIR": project})

            for prompt, rule in [
                ("my SSN is 123-45-6789", "SSN-01"),
                ("analyze customer_spreadsheet_q4.csv for Maria Lopez, DOB 03/14/1982", "DATA-02"),
            ]:
                result = run(prompt)
                self.assertEqual(result.returncode, 0, result.stderr)
                output = json.loads(result.stdout)
                self.assertEqual(output["decision"], "block")
                self.assertIn(f"Blocked by {rule}:", output["reason"])

            allowed = run("make 20 synthetic customer records")
            self.assertEqual((allowed.returncode, allowed.stdout), (0, ""), allowed.stderr)

            with open(os.path.join(log_dir, "blocked.jsonl")) as f:
                log = f.read()
            entries = [json.loads(line) for line in log.splitlines()]
            self.assertEqual([e["rule"] for e in entries], ["SSN-01", "DATA-02"])
            for entry in entries:
                self.assertEqual(set(entry), {"time", "user", "rule"})
            for secret in ("6789", "Maria", "1982"):
                self.assertNotIn(secret, log)

            with open(os.path.join(log_dir, ".gitignore")) as f:
                self.assertEqual(f.read(), "*\n")


if __name__ == "__main__":
    unittest.main()
