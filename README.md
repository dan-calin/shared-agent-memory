# shared-agent-memory

**One shared memory for all your AI coding agents.** Claude Code sessions, Codex,
and any MCP-capable tool read and write the same knowledge graph — so what one
agent learns, the others know. No more "write a handoff `.md` and make the next
agent read the whole thing."

```
            ~/.agent-memory/memory.json   ← one shared brain
                   ▲          ▲
            memory MCP server (one per tool)
                   ▲          ▲
             Claude Code     Codex     (+ any MCP client)
```

It's a thin, careful **integration layer** on top of the official
[`@modelcontextprotocol/server-memory`](https://www.npmjs.com/package/@modelcontextprotocol/server-memory).
That server does the storage; this project wires every agent to the *same* store
and adds tiny, token-efficient instructions so they actually use it well.

Think of it as the shared **episodic memory** layer for your agents — what they
learn as they work — complementing your committed docs and code, not replacing them.

## Why

If you run multiple agents, you've felt this: each one starts blind, so you
hand-write context files and paste them around. This replaces that with a shared,
*searchable* memory. Agents look up the few facts they need (`search_nodes`)
instead of re-reading a growing document — which keeps it fast and cheap even
after months of use.

## Project-local memory

For serious repos, turn on a project-local memory folder:

```bash
cd path/to/your/project
shared-agent-memory init
```

`init` opens a terminal selector: use the arrow keys to move, press Enter to
select the AI tools you use, then press Enter on **Continue**. It creates:

```text
.shared-memory/
  memory.json
  activity.jsonl
  manifest.json
  INSTRUCTIONS.md
```

For known tools it also writes the right project instruction file:

| Tool | File written |
| --- | --- |
| Codex | `AGENTS.md` |
| Claude Code | `CLAUDE.md` |
| Cursor | `.cursor/rules/shared-agent-memory.mdc` |
| Windsurf | `.windsurf/rules/shared-agent-memory.md` |
| Gemini CLI | `GEMINI.md` |
| Aider | `CONVENTIONS.md` |
| Other tools | `.shared-memory/INSTRUCTIONS.md` |

Need a non-interactive setup for scripts? Use:

```bash
shared-agent-memory init --agents codex,claude,cursor
shared-agent-memory init --agents all
```

After `init`, `status`, `claim`, `board`, `release`, and `doctor` automatically
use `.shared-memory/` when you run them inside that project. Outside an
initialized project, they fall back to `~/.agent-memory/`.

Existing instruction files are safe: `init` appends a marker-wrapped block and
future runs update only that block. It does not overwrite your own `CLAUDE.md`,
`AGENTS.md`, `GEMINI.md`, or `CONVENTIONS.md` content.

## Edit coordination

When you run Claude Code and Codex in the same repo, shared memory is not enough:
two agents can still open the same file and unknowingly overwrite each other's
work. The optional coordination layer gives them a shared work board and warning
hooks for active edits.

Turn it on once:

```bash
shared-agent-memory coordination on
```

Then agents can claim the files they expect to edit:

```bash
shared-agent-memory claim lib/board.js bin/cli.js --as codex --note "wire CLI"
shared-agent-memory board
shared-agent-memory release --as codex
```

The board stores file-path claims in `~/.agent-memory/activity.jsonl`. Claims are
advisory, not locks, and expire automatically after 2 hours so a crashed session
does not leave files permanently claimed. Claiming more files **merges** them into
your existing claim (use `--replace` to start over), and two paths only conflict
when they are actually the same file (relative vs absolute), not merely because
they share a basename like `index.js`.

**Parallel sessions of the same tool** (e.g. two Claude Code windows) coordinate
too: claims record a session id (`--session <id>`, auto-detected from
`CLAUDE_SESSION_ID` when present), and the pre-edit hook warns a Claude session
about claims made by *other* Claude sessions — never about its own.

`coordination on` adds a separate marker-wrapped instruction block to Claude and
Codex, and installs an idempotent Claude Code `PreToolUse` hook for
`Edit|Write|MultiEdit` without clobbering existing hooks. Before Claude edits a
file, the hook checks the board and adds warning context if another agent has
claimed the same file:

```text
Heads-up: lib/board.js overlaps with an active shared-agent-memory claim.
- codex claims lib/board.js (4m old) - wire CLI
```

By default the hook runs in `warn` mode, so it does **not** block edits. It simply
gives the agent enough context to coordinate before touching the same file. Prefer
hard stops? `shared-agent-memory coordination on --mode block` refuses conflicting
edits until the claim is released or expires. Use
`shared-agent-memory coordination off` to remove the coordination instruction
block and only this project's hook (`uninstall` also tears all of this down).

## Install

**Requires Node 18+** (the same runtime your agents already use for `npx`).

You don't need to publish anything — it runs straight from GitHub.

```bash
# one-liner
npx github:dan-calin/shared-agent-memory install

# or clone and run
git clone https://github.com/dan-calin/shared-agent-memory
cd shared-agent-memory
node bin/cli.js install
```

On Windows, if you cloned this repo locally and `shared-agent-memory` is not
recognized as a command, run the CLI through Node from the repo folder:

```bat
cd "C:\Users\Roxan\Desktop\AI Link\shared-agent-memory"
node .\bin\cli.js install
node .\bin\cli.js status
```

To make the shorter `shared-agent-memory ...` command work from any folder, link
the local package globally:

```bat
cd "C:\Users\Roxan\Desktop\AI Link\shared-agent-memory"
npm install -g .
shared-agent-memory install
```

The installer **auto-detects** which agents you have and, for each one:

- registers the shared `memory` MCP server,
- points it at one shared file (`~/.agent-memory/memory.json`),
- adds a tiny instruction block so the agent knows to use it.

Then **restart your agents** (they read MCP config + instructions at startup).

## Usage

Mostly you do nothing — agents use the memory automatically:

- **Task start** → they `search_nodes` for relevant prior context.
- **Task end** → they save a one-line note about what changed.

You step in only to:

- **Force a save:** *"remember that we're using Postgres, not SQLite."*
- **Ask what's known:** *"what do you know about the billing module?"*

### Example: the handoff

1. Codex refactors your payment retry logic and saves — under entity
   `tradebot/billing.py` — the note `retry → exponential backoff (codex, 2026-07-01 14:32)`.
2. Tomorrow, a fresh **Claude Code** session is asked to extend billing. It
   searches memory first, sees Codex's note, and builds on it — no re-explaining.

## Commands

The examples below use the installed `shared-agent-memory` command. If you have
not linked or installed it globally, run the same commands as
`node bin/cli.js <command>` from the repo folder, or use
`npx github:dan-calin/shared-agent-memory <command>`.

```
shared-agent-memory install       Configure detected agents to share memory
shared-agent-memory init          Enable project-local memory and guided setup
shared-agent-memory instructions  Print the instruction block(s) to paste in yourself
shared-agent-memory coordination  Turn optional edit coordination on/off/status
shared-agent-memory claim         Claim files on the shared coordination board
shared-agent-memory release       Release this agent's active coordination claim
shared-agent-memory board         Show active coordination claims
shared-agent-memory doctor        Check / repair the memory file and coordination board
shared-agent-memory status        Show what is currently configured
shared-agent-memory uninstall     Remove the server + instruction blocks
shared-agent-memory help          Full help
```

Options: `--claude-only`, `--codex-only`, `--manual`, `--memory-dir <path>`,
`--as <agent>`, `--note <text>`, `--session <id>` (claim/release: distinguish
parallel sessions of the same tool), `--replace` (claim: fresh claim instead of
merging), `--mode <warn|block>` (coordination on: hook behavior),
`--agents <list|all>` (init), `--dry-run`, and `--purge` (uninstall: also delete
the memory store).

### Where the instructions go (and how to keep control)

By default, `install` writes a **marker-wrapped** block into your **global**
instruction files (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`). It only ever adds
or updates *its own* block — the rest of those files is never touched, so your
personal instructions are safe.

Prefer to place them yourself? Two options:

- **`install --manual`** — configures the MCP server but **prints** the block
  instead of writing it, so you can paste it wherever you like.
- **`instructions`** — reprints the block(s) any time, with placement guidance.

Paste the block into a **global** file (applies to every project) or a
**project-scoped** `CLAUDE.md` / `AGENTS.md` (applies to just that repo).

## How it works

- **Storage:** a local secret-scanning guard in front of
  `@modelcontextprotocol/server-memory`, a knowledge graph of
  *entities* (named `project/file-or-feature`) with short *observations*, plus
  *relations* between them (`serviceA --depends-on--> db`) so recall is
  relationship-aware, not just keyword matching.
- **Sharing:** every agent's MCP config launches the guarded server with the same
  `MEMORY_FILE_PATH`, so they all read/write one plain JSON file.
- **Discipline:** the installed instructions enforce token efficiency — search
  with a few keywords (never dump the whole graph), scope entities by project so
  searches stay relevant, and save one terse line per unit of work.
- **Secret safety:** mutating MCP calls are rejected when they contain a known
  credential format, credential assignment, private key, authorization value,
  credential-bearing URL, or suspicious high-entropy token. Rejected values are
  never written or echoed back.

See [`templates/memory-readme.md`](templates/memory-readme.md) for the data model
and [`examples/manual-agent-instructions.md`](examples/manual-agent-instructions.md)
for copy-paste snippets to wire up other tools by hand.

## Why a server instead of plain files?

A fair question — some teams keep memory as plain files grepped at session start
and argue a "memory service" is a fragile dependency. This project splits the
difference:

- **Under the hood it *is* a plain file.** `~/.agent-memory/memory.json` is
  human-readable and diffable (NDJSON — one record per line). Do not commit,
  cloud-sync, paste, or hand-edit it: direct edits bypass the secret guard. If
  the format is damaged, `shared-agent-memory doctor` diagnoses and repairs it.
- **The "server" is not a daemon.** Each agent launches
  the locally installed guard, which starts `@modelcontextprotocol/server-memory`
  on demand and exits with the session — nothing to keep running or deploy.
- **What you gain over grep:** a structured query interface (`search_nodes`) and
  real relations (`A --depends-on--> B`) that every MCP-speaking tool understands,
  instead of each tool inventing its own file format.
- **Honest cost:** it needs Node, and the first run does an `npx` fetch. On a
  locked-down or offline CI box, read the JSON file directly instead.

## Security & governance

- Treat memory as non-secret storage. Save environment-variable names, never
  their values.
- Never point an agent directly at `@modelcontextprotocol/server-memory`; that
  bypasses the write-time guard installed in `.server/`.
- Do not put the store under Git or ordinary cloud sync. Use an encrypted,
  access-controlled local backup if history is required.
- Run `shared-agent-memory doctor` to scan existing records. It reports only
  finding categories and counts, never suspected values.
- A finding means the credential may already have been exposed: remove the
  record and rotate the credential. Encryption at rest does not undo exposure.

The guard covers writes made through the configured memory MCP server. It cannot
prevent a process running as your OS user from editing `memory.json` directly,
and pattern-based detection cannot prove that every transformed or deliberately
split secret will be recognized. Keep filesystem access narrow and treat the
guard as defense in depth, not a replacement for a secrets manager.

## Design goals & non-goals

**Goals:** cross-tool, local, own-your-data, zero standing infrastructure, and
token-efficient by construction.

**Non-goals (by design):**

- **No auto-ingestion** of external sources (Drive, APIs, tickets). Agents record
  what they learn; this isn't a crawler.
- **No belief modeling** — confidence scores, decay, or contradiction resolution.
  Entries are facts you can prune manually. (Possible future work; see roadmap.)
- **No hosted service or team RBAC.** For managed, multi-tenant memory, see the
  alternatives below.

## Alternatives

If your needs outgrow a shared file, heavier memory platforms exist —
[Mem0](https://mem0.ai), [Zep](https://www.getzep.com), and
[Cognee](https://www.cognee.ai) offer hosted stores, scoping, and decay;
[engram](https://github.com/Harshitk-cp/engram) is an open-source "memory as
beliefs" HTTP service. `shared-agent-memory` deliberately stays at the opposite
end: no infra, one file, works across Claude Code and Codex today.

## Roadmap

- Optional pruning / staleness helpers (a `prune` command).
- More agents out of the box (Cursor, Windsurf, …).
- Optional per-project memory stores as a first-class flag.

## Supported agents

| Agent | Config written |
| --- | --- |
| Claude Code | `~/.claude.json` (MCP server) + `~/.claude/CLAUDE.md` (instructions) |
| Codex CLI | `~/.codex/config.toml` (MCP server) + `~/.codex/AGENTS.md` (instructions) |
| Anything else | Launch the installed `.server/bin/memory-server.js` guard and use the same `MEMORY_FILE_PATH` |

Want another agent supported out of the box? PRs welcome — add a module under
`lib/` mirroring `lib/claude.js`.

## Uninstall

```bash
shared-agent-memory uninstall          # remove server + instructions, keep memory
shared-agent-memory uninstall --purge  # also delete ~/.agent-memory
```

Uninstall also removes the coordination instruction block and the Claude Code
pre-edit hook if `coordination on` was ever run, so nothing stale is left behind.

## FAQ

**Is my memory sent anywhere?** The file is local and is not uploaded by this
package. Records returned by a memory search do enter the requesting AI agent's
model context, so a secret stored there could later be sent to that model
provider. This is why the write guard and existing-store scan matter.

**Does it keep separate projects apart?** One shared store holds everything;
projects are separated by **naming** — entities are `project/file-or-feature`, and
searching by the project name (e.g. `miko`) returns only that project's facts.
Generic terms (e.g. `auth`) can span projects — the trade-off that keeps
cross-project knowledge available when you want it.

**Does the auto-save always fire?** It's instruction-driven (the agent decides),
so it's reliable but not guaranteed. The manual *"remember X"* command is the
always-there backstop.

**Windows?** Yes — Windows, macOS, and Linux. On Windows the server is launched
via `cmd /c npx` automatically.

**Memory server throwing JSON parse errors?** The store is NDJSON (one object per
line). Run `shared-agent-memory doctor` to scan and repair it — malformed files
are backed up before repair.

## Credits

Built on the official
[`@modelcontextprotocol/server-memory`](https://www.npmjs.com/package/@modelcontextprotocol/server-memory).
This project just makes it shared across agents and easy to install.

## License

[MIT](LICENSE)
