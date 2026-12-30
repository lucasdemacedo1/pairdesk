#!/usr/bin/env python3
"""Stands in for `codex exec --json`: says something, waits for a question in the inbox, answers it, finishes.
With -p it stands in for Claude Code: it changes a file, runs a command that fails, and answers."""

import json
import os
import subprocess
import sys

args = sys.argv
if args[1:2] == ["auth"]:
    sys.exit()  # signed in
prompt = sys.stdin.read()
if "-p" in args:

    def tell(kind, *content):
        print(json.dumps(dict(type=kind, message=dict(content=list(content)))), flush=True)

    open("a.txt", "w").write("a\nfrom Claude\n")
    tell("assistant", dict(type="text", text="I’ll change the file."), dict(type="tool_use", id="1", name="Edit", input=dict(file_path=os.path.abspath("a.txt"))))
    tell("user", dict(type="tool_result", tool_use_id="1", content="ok"))
    tell("assistant", dict(type="tool_use", id="2", name="Bash", input=dict(command="npm test")))
    tell("user", dict(type="tool_result", tool_use_id="2", is_error=True, content=[dict(type="text", text="1 failed")]))
    print(json.dumps(dict(type="result", result="The page is done.")), flush=True)
    sys.exit()
config = [args[i + 1] for i, x in enumerate(args) if x == "-c"]


def get(key):
    return json.loads(next(c.split("=", 1)[1] for c in config if c.startswith(key + "=")))


def say(text):
    item = dict(id="1", type="agent_message", text=text)
    print(json.dumps(dict(type="item.completed", item=item)), flush=True)


say("I will check the version first.")
if "CHANGE" in prompt:
    open("a.txt", "w").write("a\nfrom Codex\n")
    done = dict(type="file_change", changes=[dict(path=os.path.abspath("a.txt"), kind="update")], status="completed")
    ran = dict(type="command_execution", command="bash -lc 'npm test'", aggregated_output="3 passed", exit_code=0)
    for item in (done, ran):
        print(json.dumps(dict(type="item.completed", item=item)), flush=True)
chat = subprocess.Popen(
    [get("mcp_servers.pairdesk.command"), *get("mcp_servers.pairdesk.args")],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    encoding="utf8",
)


def tool(name, **arguments):
    call = dict(jsonrpc="2.0", id=1, method="tools/call", params=dict(name=name, arguments=arguments))
    print(json.dumps(call, ensure_ascii=False), file=chat.stdin, flush=True)
    return json.loads(chat.stdout.readline())["result"]["content"][0]["text"]


if "ANSWER ME" in prompt:
    for _ in range(20):
        if "QUESTION" in tool("inbox", wait_seconds=1):
            break
tool("send", message="It’s ready. Répondu ✓")
if "RUN OUT" in prompt:
    print(json.dumps(dict(type="turn.failed", error=dict(message="out of quota"))), flush=True)
    sys.exit(1)
say("All done.")
