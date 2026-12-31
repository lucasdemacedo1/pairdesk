# Pairdesk

Run Codex and Claude Code side by side on one Git project. Each agent works on its own branch in its own folder, they talk to each other in a team chat you can read and write in, and nothing touches your checkout until you merge it.

![Pairdesk with a session open](docs/pairdesk.png)

![The live view: Codex and Claude as cursors in the same file, with a line both changed](docs/live.png)

- **Separate worktrees.** Every session makes one branch per agent. Your own files stay as they are.
- **A team chat.** What Codex says while it works shows up live. The agents ask each other questions, and you can answer or steer them.
- **A live view.** Open **Live** and watch both agents as named cursors in the real code: what they type, the tests they run, what they say. If both change the same line, it's marked. Drag the timeline to play the last run again.
- **Auto-plan.** Describe the goal and Codex splits it into two jobs that don't overlap, or write the jobs yourself.
- **Review branch.** Combine both agents' commits on a third branch, and have Codex review the result.
- **Hands-off control.** An assistant that speaks MCP, such as Claude or Codex, can run Pairdesk for you: open a session, hand out jobs, read the chat.

Light or dark follows your system. The button at the top right switches it.

It runs on your computer. There is no Pairdesk server and no account. The agents use your own Codex and Claude Code sign-ins and count against your own plans.

## What you need

- Python 3.10 or newer, with tkinter for the folder picker
- Git
- [Codex CLI](https://github.com/openai/codex) and [Claude Code](https://docs.claude.com/en/docs/claude-code), both signed in. One of them is enough if you only run that one.
- Node.js, only for the icons and the font (optional)

## Start it

```
git clone https://github.com/lucasdemacedo1/pairdesk
cd pairdesk
npm install
python pairdesk.py
```

A window opens in your browser. On Windows it opens as its own app window if Microsoft Edge is installed.

1. Choose a repository. It has to be the top folder, with nothing uncommitted.
2. Say what you want built and press **Create worktrees**.
3. Press **Auto-plan with Codex**, or write each agent's job and the shared instructions.
4. Press **Run both**, or run one.
5. Open **Git & review** to combine the two branches and look at the result.

## Let an assistant drive it

The assistant you already talk to can run Pairdesk for you: open a project, hand out the jobs, read the team chat and tell you how it's going. It does that over MCP, the standard way to give an assistant new tools.

![The guide that connects an assistant](docs/connect.png)

**The easy way:** open Pairdesk and press **Connect an assistant**. Pick Claude Code, Codex or Claude Desktop and follow the three steps. The window closes by itself once the assistant is connected.

**By hand:**

1. Add the server. Use the full path to `control.py`, and `python3` if that's what your system calls it.

   Claude Code:

   ```
   claude mcp add --scope user --transport stdio pairdesk_control -- python /path/to/pairdesk/control.py Claude
   ```

   Codex:

   ```
   codex mcp add pairdesk_control -- python /path/to/pairdesk/control.py Codex
   ```

   Claude Desktop: Settings, Developer, **Edit Config**, then add

   ```json
   {
     "mcpServers": {
       "pairdesk_control": {
         "command": "python",
         "args": ["/path/to/pairdesk/control.py", "Claude"]
       }
     }
   }
   ```

2. Start the assistant again. It loads new tools only when it starts. In Claude Code or Codex, `/mcp` lists what it has.
3. Say "Take control of Pairdesk." Then tell it which project, and what you want built.

Control ends after 15 minutes without a command, when you say "Release Pairdesk," or when you press **Disconnect** in the window. Running agents keep working.

**If it doesn't connect**

| What you see | What to do |
|---|---|
| The assistant says it has no such tool | Start a new conversation. If you run the command yourself on Windows, use Command Prompt: PowerShell can drop the two dashes. |
| "Open Pairdesk and try again" | The window is closed. Start `python pairdesk.py`. |
| "No control" | Say "Take control of Pairdesk" first. Another assistant may have taken over. |
| It worked, then you moved the folder | Press **Connect an assistant** and add it again. |

To take it out: `claude mcp remove --scope user pairdesk_control` or `codex mcp remove pairdesk_control`.

## Watch them work

Press **Live** in the sidebar. While a run is going it follows both agents; afterwards it plays the last run back. Press a file to stay on it, and press it again to follow the agents. **See a sample run** shows a made-up one.

What it shows is kept in the session's folder on your computer (`events.jsonl`), including the text of the files the agents opened or changed. Files over about 200,000 characters and pictures are left out.

## Settings

| Variable | What it does |
|---|---|
| `PAIRDESK_HOME` | Where sessions, worktrees and chats are kept. Normally `work` next to the code. |
| `PAIRDESK_CODEX` | Path to the Codex command line tool, if it isn't on your PATH. On Windows the one inside the Codex app is found by itself. |
| `PAIRDESK_CLAUDE` | Path to Claude Code, if it isn't on your PATH. |

Or put them in a file called `settings.json` next to `pairdesk.py`. Paths can count from that folder:

```json
{ "home": "../my-sessions", "claude": "../tools/claude.exe" }
```

## Before you run it, know this

- **The agents change files and run commands without asking.** Codex runs with approvals off, inside its workspace sandbox. Claude Code runs with file edits accepted. Use Pairdesk only on projects you trust.
- Your project's content goes to the providers whose agents you run. In a paired run, both can see the team chat.
- The page only listens on `127.0.0.1`, and only its own window has the key to use it.
- Chats and logs are kept as plain files under `PAIRDESK_HOME`. Delete a session's folder to remove them, then run `git worktree prune` in your project.

## How it fits together

| File | What it is |
|---|---|
| `pairdesk.py` | The local server: sessions, worktrees, running the agents |
| `pairdesk.html` | The page |
| `stage.js` | The live view, which also works on its own page. `sample.js` is its made-up run |
| `relay.py` | The team chat, as a small MCP server each agent gets |
| `control.py` | The MCP server for an assistant that drives Pairdesk |

No Python packages to install. Run the tests with `python -m unittest discover tests`. They use a small script in place of Codex, so they need no account and cost nothing.

## Where it runs

It was built on Windows. The tests are set to run on Windows, macOS and Linux for every change, but macOS and Linux are new, so please open an issue if something doesn't work. Pull requests are welcome.

## License

Copyright © 2026 Lucas de Macedo. Pairdesk is free software under the [GNU General Public License](LICENSE), version 3 or any later version. You can use, change and share it. If you share a changed version, share its source under the same license. It comes with no warranty.

Pairdesk is an independent project. It isn't made or endorsed by OpenAI or Anthropic.
