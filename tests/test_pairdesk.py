"""python -m unittest discover tests      No accounts, network or quota needed: a small script stands in for Codex."""

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["PAIRDESK_HOME"] = str(Path(TMP.name) / "home")
os.environ["CODEX_HOME"] = str(Path(TMP.name) / "codex")
sys.path.insert(0, str(ROOT))
import control  # noqa: E402
import pairdesk as p  # noqa: E402

# Run the stand-in through this Python on every system.
start = p.sp.Popen
p.codex = "stand-in"
p.sp.Popen = lambda args, **k: start(
    [sys.executable, str(ROOT / "tests/stand_in.py"), *args[1:]] if args[0] == "stand-in" else args, **k
)


def project():
    folder = Path(tempfile.mkdtemp(dir=TMP.name))
    p.git(folder, "init", "-q")
    p.git(folder, "config", "user.name", "Test")
    p.git(folder, "config", "user.email", "test@example.test")
    (folder / "a.txt").write_text("a")
    p.git(folder, "add", ".")
    p.git(folder, "commit", "-qm", "start")
    return folder


def commit(folder, name):
    (folder / name).write_text(name)
    p.git(folder, "add", ".")
    p.git(folder, "-c", "user.name=T", "-c", "user.email=t@example.test", "commit", "-qm", name)


class Sessions(unittest.TestCase):
    def test_each_agent_gets_its_own_worktree_and_the_review_branch_has_both(self):
        repo = project()
        d = p.setup(repo, "Build it")
        s = json.loads((d / "session.json").read_text())
        with self.assertRaisesRegex(ValueError, "no commits yet"):
            p.integrate(d, s)
        commit(d / "Codex", "one.txt")
        commit(d / "Claude", "two.txt")
        self.assertIn("2 files changed", p.integrate(d, s))
        self.assertTrue((d / "Review/one.txt").exists() and (d / "Review/two.txt").exists())
        self.assertFalse((repo / "one.txt").exists(), "the original checkout never changes")

    def test_a_project_with_unsaved_changes_is_refused(self):
        repo = project()
        (repo / "b.txt").write_text("b")
        with self.assertRaisesRegex(ValueError, "commit or stash"):
            p.setup(repo, "x")


class Settings(unittest.TestCase):
    def test_the_file_next_to_the_code_is_used_and_the_environment_wins(self):
        base = Path(tempfile.mkdtemp(dir=TMP.name)).resolve()
        with mock.patch.object(control, "base", base), mock.patch.dict(os.environ):
            os.environ.pop("PAIRDESK_HOME")
            self.assertEqual(control.setting("home"), "")
            (base / "settings.json").write_text('{"home": "../work", "codex": "codex-beta"}')
            self.assertEqual(control.setting("home"), str(base.parent / "work"))
            self.assertEqual(control.setting("codex"), "codex-beta")
            os.environ["PAIRDESK_HOME"] = "elsewhere"
            self.assertEqual(control.setting("home"), "elsewhere")
            (base / "settings.json").write_text("{oops")
            self.assertRaises(SystemExit, control.setting, "codex")

    def test_codex_is_found_again_after_its_app_moved(self):
        old, new = Path(TMP.name).resolve() / "codex-1.exe", Path(TMP.name).resolve() / "codex-2.exe"
        with mock.patch.object(p, "codex", str(old)), mock.patch.object(p, "find_codex", return_value=str(new)):
            self.assertEqual(p.codex_now(), str(new))

    def test_the_codex_app_is_used_when_nothing_is_on_the_path(self):
        app = Path(tempfile.mkdtemp(dir=TMP.name))
        exe = app / "app/resources/codex.exe"
        exe.parent.mkdir(parents=True)
        exe.write_text("")
        with (
            mock.patch.object(p, "windows", True),
            mock.patch.object(p.shutil, "which", return_value=None),
            mock.patch.object(p.sp, "run", return_value=mock.Mock(stdout=str(app) + "\n")) as ran,
        ):
            self.assertEqual(p.find_codex(), str(exe))
            self.assertIn("Get-AppxPackage", ran.call_args.args[0][3])
            ran.side_effect = OSError
            self.assertEqual(p.find_codex(), "codex")


class Chat(unittest.TestCase):
    def run_codex(self, job):
        d = p.setup(project(), "Goal")
        room = uuid.uuid4().hex
        out = {}

        def go():
            try:
                out["said"] = p.agent(d, "Codex", job, d / "Codex", room=room, alone=True)
            except RuntimeError as e:
                out["error"] = str(e)

        t = threading.Thread(target=go)
        t.start()
        return d, room, out, t

    def test_what_codex_says_shows_up_live_and_a_question_gets_an_answer(self):
        d, room, out, t = self.run_codex("ANSWER ME")
        for _ in range(100):
            if any("check the version" in x["text"] for x in p.mailbox(d)):
                break
            time.sleep(0.1)
        self.assertTrue(t.is_alive(), "the message is there before the run ends")
        p.mailbox(d, room, "You", "QUESTION: ready?")
        t.join(30)
        text = [x["text"] for x in p.mailbox(d)]
        self.assertIn("It’s ready. Répondu ✓", text, "accents and quotes arrive whole")
        self.assertEqual(out["said"], "All done.")

    def test_the_story_has_both_agents_what_they_changed_and_what_failed(self):
        d = p.setup(project(), "Goal")
        room = uuid.uuid4().hex
        codex = threading.Thread(target=p.agent, args=(d, "Codex", "CHANGE ANSWER ME", d / "Codex"), kwargs=dict(room=room))
        with mock.patch.object(p, "cli", "stand-in"):
            codex.start()  # it waits for the question, so both are at work together and it's one run
            while not any(e["who"] == "Codex" for e in p.story(d)):
                time.sleep(0.05)
            self.assertEqual(p.agent(d, "Claude", "x", d / "Claude", room=room), "The page is done.")
        p.mailbox(d, room, "You", "QUESTION")
        codex.join()
        steps = p.story(d)
        kinds = [(e["who"], e["kind"]) for e in steps]
        for step in [("Codex", "start"), ("Codex", "send"), ("Codex", "end"), ("Claude", "say"), ("You", "send")]:
            self.assertIn(step, kinds)
        edits = {e["who"]: e["code"] for e in steps if e["kind"] == "edit"}
        self.assertEqual(edits["Codex"], [dict(file="a.txt", before="a", after="a\nfrom Codex\n")])
        self.assertEqual(edits["Claude"], [dict(file="a.txt", before="a", after="a\nfrom Claude\n")], "the same file, by its place in the project")
        runs = {e["who"]: e for e in steps if e["kind"] == "run"}
        self.assertEqual((runs["Codex"]["text"], runs["Codex"]["ok"]), ("npm test", True))
        self.assertEqual((runs["Claude"]["ok"], runs["Claude"]["detail"]), (False, "1 failed"))
        p.Steps(d, "Claude", d / "Claude").add("start")  # a new run, later
        self.assertEqual([(e["who"], e["kind"]) for e in p.story(d) if e["kind"] == "start"], [("Claude", "start")])

    def test_a_step_keeps_the_file_before_and_after_and_nothing_outside_the_project(self):
        d = p.setup(project(), "Goal")
        steps = p.Steps(d, "Codex", d / "Codex")
        (d / "Codex" / "new.txt").write_text("one\n")
        steps.edit(["new.txt", "../session.json", str(d / "session.json")])
        (d / "Codex" / "new.txt").write_text("two\n")
        steps.edit(["new.txt"])
        (d / "Codex" / "photo.png").write_bytes(b"\x89PNG\xff\xfe")
        steps.edit(["photo.png"])
        saved = [json.loads(x)["code"] for x in (d / "events.jsonl").read_text(encoding="utf8").splitlines()]
        self.assertEqual(saved, [[dict(file="new.txt", before="", after="one\n")], [dict(file="new.txt", before="one\n", after="two\n")]])

    def test_light_or_dark_is_remembered(self):
        p.api("theme", dict(theme="dark"))
        self.assertEqual((p.home / "theme").read_text(), "dark")
        p.api("theme", dict(theme="<script>"))
        self.assertEqual((p.home / "theme").read_text(), "dark")

    def test_the_commands_codex_wraps_are_shown_plainly(self):
        self.assertEqual(p.plain("/bin/bash -lc 'npm test'"), "npm test")
        self.assertEqual(p.plain('"C:\\\\Windows\\\\powershell.exe" -Command "git status"'), "git status")
        self.assertEqual(p.plain("ls"), "ls")

    def test_a_failed_run_says_why(self):
        _, _, out, t = self.run_codex("RUN OUT")
        t.join(30)
        self.assertIn("out of quota", out["error"])

    def test_stop_ends_a_worker(self):
        worker = start([sys.executable, "-c", "import time; time.sleep(60)"], **p.worker)
        p.end(worker)
        self.assertNotEqual(worker.wait(10), 0)

    def test_the_message_limit(self):
        d = p.setup(project(), "Goal")
        for _ in range(20):
            p.mailbox(d, "r", "Codex", "hello")
        with self.assertRaisesRegex(ValueError, "limit"):
            p.mailbox(d, "r", "Codex", "hello")


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = p.ThreadingHTTPServer(("127.0.0.1", 0), p.Handler)
        p.address = "127.0.0.1:" + str(cls.server.server_port)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def ask(self, path, body=None, **headers):
        data = None if body is None else json.dumps(body).encode()
        r = urllib.request.Request("http://" + p.address + path, data, headers)
        try:
            with urllib.request.urlopen(r) as x:
                return x.status, x.read()
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read()

    def test_only_its_own_page_can_use_it(self):
        good = {"Origin": "http://" + p.address, "X-Key": p.token}
        self.assertEqual(self.ask("/list", {}, **good)[0], 200)
        self.assertEqual(self.ask("/list", {}, **{**good, "X-Key": "wrong"})[0], 403)
        self.assertEqual(self.ask("/list", {}, **{**good, "Origin": "https://example.test"})[0], 403)
        self.assertEqual(self.ask("/", Host="example.test")[0], 403)

    def test_the_page_opens(self):
        code, page = self.ask("/")
        self.assertEqual(code, 200)
        self.assertIn(b"<title>Pairdesk</title>", page)


class Control(unittest.TestCase):
    def test_nothing_is_done_without_taking_control(self):
        control.poll("window", {})
        with self.assertRaisesRegex(ValueError, "No control"):
            control.dispatch("Claude", "sessions", {})

    def test_the_tools_are_listed(self):
        ask = json.dumps(dict(jsonrpc="2.0", id=1, method="tools/list"))
        r = subprocess.run(
            [sys.executable, str(ROOT / "control.py"), "Claude"],
            input=ask + "\n",
            capture_output=True,
            text=True,
        )
        names = [t["name"] for t in json.loads(r.stdout)["result"]["tools"]]
        self.assertIn("take_control", names)
        self.assertIn("team_chat", names)

    def test_connecting_claude_code_adds_this_copy_for_every_project(self):
        folder = Path(tempfile.mkdtemp(dir=TMP.name))
        f = folder / ".claude.json"
        old = {"mcpServers": {"pairdesk_control": {"command": "python", "args": ["/old/control.py", "Claude"]}}}
        f.write_text(json.dumps(old))
        ran = []

        def call(where, *args):
            ran.append(args)
            start = list(args[args.index("--") + 1 :])
            f.write_text(json.dumps({"mcpServers": {"pairdesk_control": dict(command=start[0], args=start[1:])}}))

        with (
            mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": str(folder)}),
            mock.patch.object(p, "cli", sys.executable),
            mock.patch.object(p, "call", call),
        ):
            self.assertFalse(p.added("Claude"), "an old copy somewhere else doesn't count")
            self.assertTrue(p.connect("Claude")["Claude"]["added"])
            p.connect("Claude")
        self.assertEqual(len(ran), 1, "added once")
        self.assertEqual(ran[0][1:5], ("mcp", "add", "--scope", "user"))
        self.assertIn("PAIRDESK_HOME=" + p.home.as_posix(), ran[0])

    def test_connecting_says_when_the_assistant_is_missing(self):
        with mock.patch.object(p, "codex", "not-installed-here"), self.assertRaisesRegex(ValueError, "wasn't found"):
            p.connect("Codex")
        with self.assertRaisesRegex(ValueError, "Unknown"):
            p.connect("rm")


if __name__ == "__main__":
    unittest.main()
