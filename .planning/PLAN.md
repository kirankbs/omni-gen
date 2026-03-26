# OmniGen Implementation Plan

## Context

Currently maintaining parallel configs across Claude Code (`~/.claude/`, `CLAUDE.md`) and GitHub Copilot CLI (`~/.copilot/`, `copilot-instructions.md`). Both have overlapping instruction files, different session storage, different skill/plugin ecosystems, and lock into their respective provider stacks.

OmniGen replaces both with a single CLI using `.omnigen/` for everything. Works with any LLM provider (Anthropic, OpenAI, Google, Ollama, Azure, Bedrock). One set of instructions, one skill library, one memory system, one session history.

## Tech Stack

| Choice | Why |
|--------|-----|
| TypeScript (Node.js) | Same runtime as Claude Code, rich ecosystem |
| pnpm monorepo | Strict deps, fast installs, clean package boundaries |
| ink (React for CLI) | Composable TUI components |
| commander.js | CLI argument parsing, headless mode |
| better-sqlite3 | Synchronous SQLite, atomic writes, no native compilation issues |
| Zod | Config/schema validation with type inference |
| vitest | Fast TS-native testing |
| Own provider adapters | No LiteLLM — zero external deps on critical path, full control |

## Monorepo Structure

```
omni-gen/
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── vitest.config.ts
├── bin/
│   └── omnigen.ts                    # Entry point
├── packages/
│   ├── config/src/                   # Config loading + validation
│   │   ├── loader.ts                 # Layered: global → project → env → CLI flags
│   │   ├── schema.ts                 # Zod schemas for all config files
│   │   ├── instructions.ts           # OMNIGEN.md loader + merge logic
│   │   └── env.ts                    # OMNIGEN_* env var handling
│   │
│   ├── providers/src/                # LLM provider adapters
│   │   ├── base-adapter.ts           # Abstract provider interface
│   │   ├── registry.ts               # Registration + auto-detect from env
│   │   ├── anthropic.ts              # Anthropic Messages API
│   │   ├── openai.ts                 # OpenAI chat completions
│   │   ├── google.ts                 # Google Gemini
│   │   ├── ollama.ts                 # Ollama (local models)
│   │   ├── bedrock.ts                # AWS Bedrock
│   │   ├── azure-openai.ts           # Azure OpenAI
│   │   └── openai-compatible.ts      # Generic (LM Studio, Together, Groq)
│   │
│   ├── core/src/                     # Agent loop + orchestrator
│   │   ├── agent-loop.ts             # Plan → tool use → observe → iterate
│   │   ├── orchestrator.ts           # Session coordinator
│   │   ├── context-manager.ts        # Token counting, compaction, warnings
│   │   ├── model-router.ts           # Auto-select model by task complexity
│   │   ├── parallel-pool.ts          # Parallel sub-agent management
│   │   └── types.ts                  # Core types
│   │
│   ├── tools/src/                    # Built-in tools
│   │   ├── registry.ts               # Tool registration + discovery
│   │   ├── permissions.ts            # Trust levels + pattern matching
│   │   ├── file-read.ts
│   │   ├── file-write.ts
│   │   ├── file-edit.ts              # Surgical string replacement
│   │   ├── search-grep.ts            # ripgrep wrapper
│   │   ├── search-glob.ts            # Fast glob matching
│   │   ├── shell.ts                  # Bash with timeout + permissions
│   │   ├── git.ts                    # Git operations
│   │   ├── web-fetch.ts
│   │   ├── web-search.ts
│   │   └── mcp-bridge.ts             # Proxy MCP tools into registry
│   │
│   ├── extensions/src/               # Skills, plugins, hooks, MCP
│   │   ├── skills/
│   │   │   ├── loader.ts             # Parse SKILL.md frontmatter
│   │   │   ├── runner.ts             # Execute as restricted sub-agent
│   │   │   └── types.ts
│   │   ├── plugins/
│   │   │   ├── loader.ts
│   │   │   ├── marketplace.ts        # Git-based install/update
│   │   │   └── types.ts
│   │   ├── hooks/
│   │   │   ├── engine.ts             # Lifecycle dispatch
│   │   │   ├── runner.ts             # TS/JS execution with typed I/O
│   │   │   └── types.ts
│   │   └── mcp/
│   │       ├── client.ts             # stdio + HTTP SSE
│   │       ├── manager.ts            # Lifecycle, auth, credentials
│   │       └── types.ts
│   │
│   ├── persistence/src/              # Storage
│   │   ├── session-store.ts          # SQLite: sessions + messages
│   │   ├── memory-store.ts           # Markdown + MEMORY.md index
│   │   ├── plan-store.ts
│   │   ├── task-store.ts             # Tasks with dependencies
│   │   ├── history-store.ts          # SQLite: command history
│   │   └── cost-tracker.ts           # SQLite: per-session/project/month costs
│   │
│   └── ui/src/                       # Terminal UI
│       ├── app.tsx                    # ink root component
│       ├── components/
│       │   ├── chat.tsx
│       │   ├── status-bar.tsx        # Model | cost | context% | provider
│       │   ├── tool-output.tsx
│       │   ├── permission-prompt.tsx
│       │   ├── model-picker.tsx
│       │   ├── cost-dashboard.tsx
│       │   └── diff-view.tsx
│       ├── headless.ts               # No-TUI for CI/CD
│       └── ide-bridge.ts             # WebSocket for IDE extensions
│
├── e2e/                              # End-to-end tests
└── docs/
```

---

## Phased Implementation

### Phase 1: Foundation — CLI + Single Provider + Core Tools
**Goal:** `omnigen "list files in src/"` works end-to-end with Anthropic.

**Tasks:**
1. Scaffold monorepo: `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.config.ts`
2. `packages/config` — Zod schemas, layered config loader, env var handling, OMNIGEN.md parser
3. `packages/providers` — `BaseProviderAdapter`, `ProviderRegistry`, `AnthropicAdapter` (Messages API, streaming, tool_use)
4. `packages/tools` — `ToolRegistry`, `PermissionEngine` (ask-everything mode), core tools: `file_read`, `file_write`, `file_edit`, `search_grep`, `search_glob`, `shell`
5. `packages/core` — `AgentLoop` (single-turn: user → LLM → tools → response), `ContextManager` (token counting)
6. `bin/omnigen.ts` — commander.js entry, one-shot mode
7. `omnigen init` — creates `.omnigen/` + `OMNIGEN.md` scaffold

**Files to create:**
- `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.config.ts`, `.eslintrc.cjs`
- `bin/omnigen.ts`
- `packages/config/src/{index,loader,schema,instructions,env}.ts` + `package.json`
- `packages/providers/src/{index,base-adapter,registry,anthropic}.ts` + `package.json`
- `packages/tools/src/{index,registry,permissions,file-read,file-write,file-edit,search-grep,search-glob,shell}.ts` + `package.json`
- `packages/core/src/{index,agent-loop,orchestrator,context-manager,types}.ts` + `package.json`

**Verification:** `omnigen "what files are in this directory?"` works with Anthropic.

---

### Phase 2: Interactive TUI + Multi-Provider
**Goal:** Full interactive sessions. Model switching. 4 providers.

**Tasks:**
1. `packages/ui` — ink TUI: chat, status bar, tool output, permission prompts
2. Multi-turn conversation in agent loop
3. `OpenAIAdapter`, `GoogleAdapter`, `OllamaAdapter`
4. `/model` mid-session switching with context preservation
5. `ContextManager` — compaction with `/compact`, context % warnings
6. `PermissionEngine` — trust levels, pattern matching, learning
7. `omnigen model list/set`, `omnigen provider list/add`

**Verification:** Interactive session → switch Claude to GPT mid-conversation → context preserved.

---

### Phase 3: Persistence + Cost + Memory
**Goal:** Resume sessions. Track costs. Remember across sessions.

**Tasks:**
1. `packages/persistence` — SQLite stores (`better-sqlite3`)
2. `SessionStore` — save/resume with full message history
3. `CostTracker` — real-time token/cost accounting, status bar integration
4. `MemoryStore` — MEMORY.md + typed memory files (user/feedback/project/reference)
5. `HistoryStore` — command history, ctrl+r search
6. `/undo`, `/rewind` support
7. `omnigen cost`, `omnigen cost summary`, `omnigen resume`

**Verification:** Session → work → exit → `omnigen resume` restores context. `omnigen cost` accurate.

---

### Phase 4: Extensions
**Goal:** Skills, plugins, hooks, MCP all work.

**Tasks:**
1. Skill loader (SKILL.md parsing) + skill runner (restricted sub-agent)
2. Plugin system — git install, `plugin.json` manifest, tool/hook injection
3. Hook engine — lifecycle dispatch, TS/JS execution, typed I/O
4. MCP client — stdio + HTTP SSE, server lifecycle, credentials
5. `omnigen skill add/list/run`, `omnigen plugin add/list`, `omnigen mcp add/list`
6. `/skills` in-session command

**Verification:** `omnigen skill add <git-url>` → `/skill-name` invokes correctly with restricted tools.

---

### Phase 5: Advanced Differentiators
**Goal:** Model routing, parallel agents, plan mode, CI/CD, IDE bridge.

**Tasks:**
1. `ModelRouter` — complexity heuristic, cheapest-capable, aliases
2. `ParallelPool` — `/delegate` sub-agents, result aggregation
3. Plan mode — explore-only, structured plans
4. Task system — create, track, dependencies
5. Headless mode — `--headless --autonomous --format json`
6. IDE bridge — WebSocket for editor extensions
7. Session export/import
8. `omnigen migrate` — import from `~/.claude/` and `~/.copilot/`

**Verification:** `omnigen --headless --autonomous "run vitest and fix failures"` in CI.

---

### Phase 6: Polish
**Goal:** Production-ready, fast, well-tested.

**Tasks:**
1. Budget alerts and cost controls
2. Git tool (worktree support, auto-branch naming)
3. Keybindings (vim-compatible, 15 contexts)
4. Comprehensive test suite (see TESTS.md)
5. `npx omnigen` zero-install
6. Startup < 500ms

**Verification:** `time omnigen --version` < 500ms. Full test suite green.

---

## CLI Commands

### Shell Commands
| Command | Description |
|---------|-------------|
| `omnigen` | Start interactive TUI session |
| `omnigen "prompt"` | One-shot mode |
| `omnigen --headless --autonomous` | CI/CD mode |
| `omnigen --format json` | JSON output for piping |
| `omnigen init` | Initialize `.omnigen/` in current project |
| `omnigen config [get\|set]` | View/edit config |
| `omnigen model [list\|set\|route]` | Model management |
| `omnigen provider [list\|add]` | Provider management |
| `omnigen resume [session-id]` | Resume session |
| `omnigen session [list\|export\|import]` | Session management |
| `omnigen skill [list\|add\|run\|remove]` | Skill management |
| `omnigen plugin [list\|add\|remove]` | Plugin management |
| `omnigen mcp [list\|add\|remove]` | MCP server management |
| `omnigen cost [summary\|budget]` | Cost tracking |
| `omnigen plan [list]` | Plan management |
| `omnigen task [list\|create]` | Task management |
| `omnigen migrate` | Import from ~/.claude/ or ~/.copilot/ |

### In-Session Slash Commands
| Command | Description |
|---------|-------------|
| `/model <name>` | Switch model mid-session |
| `/compact` | Summarize and reduce context |
| `/cost` | Show session cost |
| `/plan` | Toggle plan mode |
| `/undo` | Undo last file change |
| `/rewind` | Rewind conversation |
| `/delegate "task"` | Spawn parallel sub-agent |
| `/skills` | List and invoke skills |
| `/share` | Export session |
| `/context` | Show context window usage |

### Environment Variables
```
OMNIGEN_HOME           Override ~/.omnigen location
OMNIGEN_MODEL          Override default model
OMNIGEN_PROVIDER       Override default provider
OMNIGEN_ALLOW_ALL      Skip permission prompts (CI mode)
OMNIGEN_DEBUG          Debug logging
OMNIGEN_NO_TELEMETRY   Disable telemetry
ANTHROPIC_API_KEY      Anthropic
OPENAI_API_KEY         OpenAI
GOOGLE_API_KEY         Google Gemini
OLLAMA_HOST            Ollama (default: http://localhost:11434)
```

---

## Migration Strategy (`omnigen migrate`)

| Source | Destination |
|--------|------------|
| `~/.claude/CLAUDE.md` | `~/.omnigen/OMNIGEN.md` (merge) |
| `~/.copilot/copilot-instructions.md` | merge into `OMNIGEN.md` |
| `~/.claude/skills/` | `~/.omnigen/skills/` (copy git repos) |
| `~/.claude/memory/` | `~/.omnigen/memory/` (copy md + index) |
| `~/.claude/hooks/` | `~/.omnigen/hooks/` (convert JS → TS wrappers) |
| `~/.claude/settings.json` | `~/.omnigen/config.json` |
| `~/.copilot/mcp-config.json` | `~/.omnigen/mcp/servers.json` |
| Project `CLAUDE.md` | `OMNIGEN.md` (rename) |
| Project `.claude/` | `.omnigen/` (restructure) |

---

## Key Design Decisions

1. **SQLite over scattered JSON** — Claude Code's JSON approach doesn't scale. SQLite gives atomic writes, indexed queries, corruption resistance.
2. **Own provider adapters over LiteLLM** — LiteLLM is Python, adds proxy. Own TS adapters = zero deps on critical path, full control.
3. **ink over blessed** — React component model for TUI. Composable, testable.
4. **Markdown for memory/plans, SQLite for sessions/costs** — Human-readable where you edit, structured where you query.
5. **Trust levels over per-tool asking** — Pattern-based permission learning reduces friction without sacrificing safety.
