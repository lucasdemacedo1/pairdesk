# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Lucas de Macedo
"""Session-local Pairdesk mailbox. Each subprocess has a fixed sender."""

import json
import sqlite3
import sys
import time
from contextlib import closing


def table(db):
    db.execute(
        "CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, run TEXT, sender TEXT, stamp TEXT, body TEXT)"
    )
    # live: something an agent said while it worked, copied here to be read. Posted with send: '' (only those count towards the limit and reach a teammate's inbox).
    if "live" not in [c[1] for c in db.execute("PRAGMA table_info(posts)")]:
        db.execute("ALTER TABLE posts ADD COLUMN live TEXT DEFAULT ''")


def record(d, run, sender, text, stamp=None):
    text = "\n".join(
        x for x in text.splitlines() if not (x.startswith("::") and x.endswith("}"))
    ).strip()  # Codex's own markers, not words
    if not text:
        return
    with closing(sqlite3.connect(str(d / "thread.db"), timeout=8)) as db:
        table(db)
        for i in range(0, len(text.strip()), 6000):
            db.execute(
                "INSERT INTO posts(run,sender,stamp,body,live) VALUES(?,?,?,?,'live')",
                (run, sender, stamp or time.strftime("%m/%d %H:%M:%S"), text.strip()[i : i + 6000]),
            )
        db.commit()


def mailbox(d, run=None, sender=None, text=None, after=0, live=True):
    with closing(sqlite3.connect(str(d / "thread.db"), timeout=8)) as db:
        table(db)
        if text is not None:
            db.execute("BEGIN IMMEDIATE")
            if (
                db.execute(
                    "SELECT count(*) FROM posts WHERE run=? AND sender=? AND live=''", (run, sender)
                ).fetchone()[0]
                >= 20
            ):
                raise ValueError("Message limit reached. Finish without further posts.")
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 2500:
                raise ValueError("Use 1–2500 characters.")
            db.execute(
                "INSERT INTO posts(run,sender,stamp,body) VALUES(?,?,?,?)",
                (run, sender, time.strftime("%m/%d %H:%M:%S"), text.strip()),
            )
            db.commit()
        return [
            dict(id=i, run=r, sender=s, time=t, text=b)
            for i, r, s, t, b in db.execute(
                "SELECT id,run,sender,stamp,body FROM posts WHERE id>? AND (? IS NULL OR run=?) AND (? OR live='') ORDER BY id DESC LIMIT 300",
                (after, run, run, live),
            )
        ][::-1]


def serve(d, run, sender):
    cursor = 0
    tools = [
        dict(
            name="send",
            description="Post a question, an answer or a short project update to the team chat, where your teammate and your lead read it. Never send secrets.",
            inputSchema=dict(
                type="object",
                properties=dict(message=dict(type="string", maxLength=2500)),
                required=["message"],
            ),
        ),
        dict(
            name="inbox",
            description="Read new messages. Optional wait_seconds waits up to 20 seconds for one.",
            inputSchema=dict(
                type="object", properties=dict(wait_seconds=dict(type="integer", minimum=0, maximum=20))
            ),
        ),
    ]
    sys.stdin.reconfigure(encoding="utf8", errors="replace")
    for line in sys.stdin:
        q = json.loads(line)
        if "id" not in q:
            continue
        reply = dict(jsonrpc="2.0", id=q["id"])
        try:
            method = q["method"]
            p = q.get("params", {})
            if method == "initialize":
                result = dict(
                    protocolVersion=p["protocolVersion"],
                    capabilities=dict(tools={}),
                    serverInfo=dict(name="pairdesk", version="1.0.0"),
                )
            elif method == "tools/list":
                result = dict(tools=tools)
            elif method == "ping":
                result = {}
            elif method == "tools/call":
                a = p.get("arguments", {})
                if p["name"] == "send":
                    mailbox(d, run, sender, a["message"])
                    out = "Posted. Check inbox for replies."
                elif p["name"] == "inbox":
                    end = time.monotonic() + min(20, int(a.get("wait_seconds", 0)))
                    while True:
                        rows = mailbox(d, run, after=cursor, live=False)
                        if rows:
                            cursor = rows[-1]["id"]
                        new = [x for x in rows if x["sender"] != sender]
                        if new or time.monotonic() >= end:
                            break
                        time.sleep(0.35)
                    out = json.dumps(new) if new else "No new messages."
                else:
                    raise ValueError("Unknown tool")
                result = dict(content=[dict(type="text", text=out)])
            else:
                raise ValueError("Unsupported method")
            reply["result"] = result
        except Exception as e:
            reply["error"] = dict(code=-32602, message=str(e))
        print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    from pathlib import Path

    serve(Path(sys.argv[1]), sys.argv[2], sys.argv[3])
