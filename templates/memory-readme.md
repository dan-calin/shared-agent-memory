# Shared Agent Memory (data store)

This folder is the shared "brain" for all your AI coding agents (Claude Code,
Codex, any MCP client). They read and write the same file so what one agent
learns, the others know. Think of it as shared **episodic memory** — what your
agents learn as they work — complementing your committed docs, not replacing them.

- **Data file:** `{{MEMORY_DIR}}/memory.json` — newline-delimited JSON (NDJSON),
  one record per line; readable and diffable, but intentionally not for source control
- **Server:** a local secret-scanning guard in `.server/`, which launches
  `@modelcontextprotocol/server-memory` on demand (no daemon)

## Data model (keep it tiny)

- **Entity** — a thing you work on. Name it `project/file-or-feature`
  (e.g. `tradebot/billing.py`, `tradebot/auth`) so multiple projects sharing
  this one store don't bleed together.
- **Observation** — one short fact attached to an entity:
  `"retry -> exponential backoff (codex, 2026-07-01 14:32)"`.
- **Relation** — a link between entities: `tradebot/auth --depends-on--> tradebot/db`.
  Worth recording — it makes retrieval relationship-aware, not just keyword search.

Searches stay predictable only if entities are named consistently.

## What agents do

1. **Task start** — `search_nodes("tradebot billing")` to load relevant facts.
   Never `read_graph` (it dumps everything = expensive).
2. **Task end, or on "remember X"** — save one terse line via `add_observations`
   (or `create_entities`, named `project/file-or-feature`). Link related entities
   with `create_relations` when it helps future recall.

## Secret-safety rules

- Never save API keys, tokens, passwords, cookies, authorization headers, private
  keys, `.env` values, or credential-bearing URLs.
- Save only an environment-variable name (for example `OPENAI_API_KEY`) or
  `[REDACTED]`, never its value.
- All writes must use the memory MCP tools. Never hand-edit `memory.json`; doing
  so bypasses the write-time secret guard.
- The guard rejects the complete write rather than storing a partially redacted
  record. `shared-agent-memory doctor` also scans existing records without
  printing suspected values.

## Token-efficiency rules

- Search with **1-3 keywords**, one search per task.
- Prefix entities with the **project** so a search returns only that project's facts.
- **Never `read_graph`** unless auditing the whole store.
- Observations are **one line**: `what changed (agent, YYYY-MM-DD HH:MM)`
  (the entity name already says which file/feature). No prose.
- Save **once** per unit of work, not per edit. Don't create duplicate entities.

## Maintenance

- **Inspect:** run `shared-agent-memory doctor`. If you open `memory.json`
  manually, do not paste its contents into chat or logs.
- **Format:** it is **NDJSON — one JSON object per line.** If you hand-edit, keep
  that shape; do **not** pretty-print it, or the server will fail to load it.
- **Broken?** If the server throws a JSON parse error, run
  `shared-agent-memory doctor` — it detects a pretty-printed file and rewrites it
  as NDJSON (backing up the original first).
- **Reset:** delete `memory.json` (it is recreated empty).
- **Version / backup:** do not commit or cloud-sync this folder. If you need
  backups, use an encrypted local backup with tightly restricted access.

## Connecting another tool

Run `shared-agent-memory install` for supported agents. Other tools must launch
`{{MEMORY_DIR}}/.server/bin/memory-server.js` with Node and set
`MEMORY_FILE_PATH={{MEMORY_DIR}}/memory.json`; pointing directly at the upstream
server bypasses secret protection.
