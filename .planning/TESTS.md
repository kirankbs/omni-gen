# OmniGen Test Plan

## Test Structure

```
omni-gen/
├── packages/
│   ├── config/src/__tests__/
│   ├── providers/src/__tests__/
│   ├── core/src/__tests__/
│   ├── tools/src/__tests__/
│   ├── extensions/src/__tests__/
│   ├── persistence/src/__tests__/
│   └── ui/src/__tests__/
├── e2e/
│   ├── cli.test.ts
│   ├── providers/
│   ├── tools/
│   ├── extensions/
│   ├── sessions/
│   └── fixtures/
│       ├── mock-llm-server.ts
│       ├── test-config/
│       └── helpers.ts
└── vitest.config.ts
```

## Testing Strategy

- **Unit tests**: Fast, no I/O, mock all external deps. Run on every save.
- **Integration tests**: Real filesystem + SQLite, mock LLM providers. Run pre-commit.
- **E2E tests**: Full CLI binary against mock LLM HTTP server. Run in CI.
- **Provider contract tests**: Same suite run against every adapter. Ensures uniform behavior.

---

## Unit Tests

### packages/config — Configuration Loading (12 tests)

| ID | Test | Verifies |
|----|------|----------|
| C-1 | Load default config when no files exist | Falls back to defaults (provider=anthropic, trust=standard) |
| C-2 | Load global config from `~/.omnigen/config.json` | Reads and validates against Zod schema |
| C-3 | Project config overrides global config | `.omnigen/config.json` fields override global |
| C-4 | Env vars override file config | `OMNIGEN_MODEL=gpt-4o` takes precedence |
| C-5 | CLI flags override everything | `--model opus` beats env vars and config |
| C-6 | Invalid config schema rejected with clear error | Typo in trust_level → Zod error with path |
| C-7 | Missing optional fields use defaults | No `routing` key → routing disabled, no crash |
| C-8 | OMNIGEN.md parsed from project root | Reads file, returns string content |
| C-9 | OMNIGEN.md merge order correct | Global + project + team merged in priority order |
| C-10 | Unknown keys warn but don't crash | Forward-compat for future config versions |
| C-11 | Credentials resolve from env var refs | `"api_key_env": "ANTHROPIC_API_KEY"` → reads process.env |
| C-12 | Empty OMNIGEN.md returns empty string | Edge case: file exists but empty |

### packages/providers — Provider Adapters (20 tests)

| ID | Test | Verifies |
|----|------|----------|
| P-1 | AnthropicAdapter.translateMessages formats correctly | User/assistant/tool → Anthropic Messages API format |
| P-2 | AnthropicAdapter.translateTools formats tool_use schema | ToolDefinition[] → Anthropic tool format |
| P-3 | AnthropicAdapter.stream yields correct chunks | Mock HTTP → text, tool_use, done chunks |
| P-4 | AnthropicAdapter.stream handles 429 rate limit | Retries with backoff, error after max retries |
| P-5 | AnthropicAdapter.stream handles timeout | Error chunk, doesn't hang |
| P-6 | AnthropicAdapter.capabilities returns correct limits | claude-sonnet-4-6 → 200K context, correct pricing |
| P-7 | OpenAIAdapter.translateMessages formats correctly | Messages → OpenAI chat format |
| P-8 | OpenAIAdapter.translateTools formats functions | ToolDefinition[] → OpenAI function format |
| P-9 | OpenAIAdapter.stream handles SSE | Mock SSE → correct chunks |
| P-10 | GoogleAdapter.translateMessages formats correctly | Messages → Gemini generateContent format |
| P-11 | GoogleAdapter.translateTools formats declarations | ToolDefinition[] → Gemini tool format |
| P-12 | OllamaAdapter connects to local endpoint | Mock API → model listing, streaming |
| P-13 | OllamaAdapter handles connection refused | Clear error when Ollama not running |
| P-14 | ProviderRegistry.autoDetect finds from env | ANTHROPIC_API_KEY + OPENAI_API_KEY → both registered |
| P-15 | ProviderRegistry.autoDetect empty when no keys | No keys → empty list, helpful message |
| P-16 | ProviderRegistry.resolve throws for unknown | `resolve("nonexistent")` → ProviderNotFoundError |
| P-17 | Token usage extracted correctly per provider | Each adapter stream → correct TokenUsage |
| P-18 | Empty tool list handled | No tools → request without tools field |
| P-19 | Vision content handled | Image blocks → provider-specific format |
| P-20 | Context preserved on provider switch | Messages Anthropic → OpenAI format without loss |

### packages/core — Agent Loop & Orchestrator (20 tests)

**Agent Loop (14):**

| ID | Test | Verifies |
|----|------|----------|
| AL-1 | Single-turn text response | No tools → text events, then done |
| AL-2 | Single-turn with tool call | LLM requests file_read → executed → result back → response |
| AL-3 | Multi-turn preserves history | 3 exchanges → all 6 messages in context |
| AL-4 | Sequential tool chain | file_read → shell → results → coherent response |
| AL-5 | Parallel tool calls | 3 tools at once → all executed → batched back |
| AL-6 | Permission denied stops tool | User denies → tool not run, LLM informed |
| AL-7 | Max iterations limit | 5 rounds max → stops, emits warning |
| AL-8 | Context overflow triggers compaction | 80% full → auto-compact |
| AL-9 | Context warnings at thresholds | 65%→info, 75%→warning, 85%→critical |
| AL-10 | Cost events after each LLM call | Each completion → cost_update with USD |
| AL-11 | Malformed tool call handled | Invalid JSON → error to LLM, retry |
| AL-12 | Tool execution error handled | Tool throws → error result, loop continues |
| AL-13 | System prompt includes OMNIGEN.md | Instructions in system message |
| AL-14 | Stop sequences respected | Hit stop → stream ends cleanly |

**Context Manager (5):**

| ID | Test | Verifies |
|----|------|----------|
| CM-1 | Token counting within 10% | Compare against known Anthropic counts |
| CM-2 | Compaction summarizes early messages | 20 msgs → summary + last 5 |
| CM-3 | Compaction preserves referenced results | Referenced tool result kept |
| CM-4 | Context percentage correct | 50K/200K → 25% remaining |
| CM-5 | Compaction threshold configurable | Default 80%, overridable |

**Model Router (6):**

| ID | Test | Verifies |
|----|------|----------|
| MR-1 | Simple prompt → cheap model | "rename variable" → haiku |
| MR-2 | Complex prompt → smart model | "redesign auth" → opus |
| MR-3 | /model overrides routing | User sets opus → stays opus |
| MR-4 | Alias resolution | "fast"→haiku, "smart"→opus |
| MR-5 | Routing disabled when config says so | `enabled: false` → always default |
| MR-6 | Offline fallback | Network down + Ollama → routes local |

### packages/tools — Tool System (28 tests)

| ID | Test | Verifies |
|----|------|----------|
| T-1 | file_read reads with line numbers | Content with line prefix |
| T-2 | file_read offset + limit | offset=10, limit=5 → lines 10-14 |
| T-3 | file_read nonexistent → error | Clear message, no crash |
| T-4 | file_read binary → warning | "binary file" message |
| T-5 | file_write creates new file | File exists after write |
| T-6 | file_write creates intermediate dirs | `a/b/c/file.ts` → dirs created |
| T-7 | file_write overwrites existing | Content replaced |
| T-8 | file_edit replaces unique string | Found once → replaced |
| T-9 | file_edit fails non-unique | Found 3 times → error |
| T-10 | file_edit replace_all | All 3 replaced |
| T-11 | file_edit preserves indentation | Whitespace maintained |
| T-12 | file_edit nonexistent → error | Not crash |
| T-13 | search_grep finds matches | Regex → matching lines + paths |
| T-14 | search_grep glob filter | `*.ts` only → no .js results |
| T-15 | search_grep case insensitive | `-i` → matches any case |
| T-16 | search_grep respects .gitignore | node_modules excluded |
| T-17 | search_glob finds by pattern | `**/*.test.ts` → all test files |
| T-18 | search_glob sorted by mtime | Most recent first |
| T-19 | shell executes and returns output | `echo hello` → "hello" |
| T-20 | shell timeout | Infinite loop → killed, error |
| T-21 | shell captures stderr | Failing command → stderr in output |
| T-22 | shell working directory persists | `cd /tmp && pwd` → "/tmp" |
| T-23 | shell rejects denied commands | `rm -rf /` → blocked |
| T-24 | git status parsed | Clean/dirty detection |
| T-25 | git diff returns changes | Staged + unstaged |
| T-26 | web_fetch retrieves content | Mock HTTP → content |
| T-27 | web_fetch respects allowlist | Blocked domain → error |
| T-28 | web_fetch timeout | Slow server → timeout error |

### packages/tools — Permission Engine (10 tests)

| ID | Test | Verifies |
|----|------|----------|
| PE-1 | Restricted: asks for every write | file_write → permission_request |
| PE-2 | Standard: auto-approves reads | file_read → no prompt |
| PE-3 | Standard: asks for unmatched shell | `rm file` not allowed → prompt |
| PE-4 | Standard: auto-approves matched | `npm test` matches `npm *` → approve |
| PE-5 | Autonomous: approves all in patterns | All configured → auto |
| PE-6 | Deny overrides allow | `.env*` denied even in autonomous |
| PE-7 | Learning: 3 approvals → offer auto | Approve vitest 3x → "Add?" |
| PE-8 | Wildcard matches correctly | `npm *` matches `npm test`, not `npx` |
| PE-9 | Path patterns match correctly | `src/**` → `src/a/b.ts`, not `tests/` |
| PE-10 | Permissions persist across sessions | Saved to permissions.json |

### packages/extensions — Skills (7 tests)

| ID | Test | Verifies |
|----|------|----------|
| SK-1 | Parse SKILL.md frontmatter | Name, version, params, tools extracted |
| SK-2 | Typed parameters validate input | Invalid enum → error |
| SK-3 | Skill runner restricts tools | Declared [read, grep] → shell blocked |
| SK-4 | Skill content as system prompt | SKILL.md body → agent instructions |
| SK-5 | List installed skills | Scans dirs → metadata list |
| SK-6 | Skill not found → error | Clear message + suggestions |
| SK-7 | Project skills override global | Same name → project wins |

### packages/extensions — Plugins (6 tests)

| ID | Test | Verifies |
|----|------|----------|
| PL-1 | Parse plugin.json manifest | name, tools, hooks, instructions |
| PL-2 | Plugin tools registered | Callable like built-in |
| PL-3 | Plugin hooks fire correctly | session_start hook runs |
| PL-4 | Install from git URL | Clone, validate, register |
| PL-5 | Invalid manifest rejected | Missing fields → error |
| PL-6 | Removal cleans up | Tools + hooks deregistered |

### packages/extensions — Hooks (8 tests)

| ID | Test | Verifies |
|----|------|----------|
| HK-1 | Session start hooks fire | Runs on init, can inject context |
| HK-2 | Pre-tool can block | `{ block: true }` → tool skipped |
| HK-3 | Pre-tool can modify params | Changed params → tool sees modified |
| HK-4 | Post-tool receives result | Gets result object |
| HK-5 | Hook error doesn't crash | Throws → logged, continues |
| HK-6 | Hook timeout kills | Hangs → killed after 5s |
| HK-7 | Multiple hooks in order | Directory sort order |
| HK-8 | Project after global | Global first, then project |

### packages/extensions — MCP (7 tests)

| ID | Test | Verifies |
|----|------|----------|
| MCP-1 | stdio transport starts process | Spawn, initialize protocol |
| MCP-2 | HTTP transport connects | Handshake successful |
| MCP-3 | Tools discovered + registered | 3 server tools → 3 in registry |
| MCP-4 | Tool call proxied | Forward request, return response |
| MCP-5 | Server crash handled | Error returned, restart attempted |
| MCP-6 | Credential storage | OAuth token saved → reused |
| MCP-7 | Auto-start on session init | `auto_start: true` → running |

### packages/persistence — Session Store (9 tests)

| ID | Test | Verifies |
|----|------|----------|
| SS-1 | Create session | Insert with metadata |
| SS-2 | Append message | Retrievable with correct role/content |
| SS-3 | Resume loads history | 20 messages → all 20 returned |
| SS-4 | List by project | Filter → correct subset |
| SS-5 | List ordered by recency | Latest first |
| SS-6 | Export valid JSON | Parseable, all data |
| SS-7 | Import creates session | Accessible via resume |
| SS-8 | Concurrent writes safe | SQLite WAL → both succeed |
| SS-9 | Auto-create database | No file → created with schema |

### packages/persistence — Cost Tracker (8 tests)

| ID | Test | Verifies |
|----|------|----------|
| CT-1 | Record cost event | Row with provider, model, tokens, USD |
| CT-2 | Session total | 5 events → correct sum |
| CT-3 | Daily total | Across sessions today |
| CT-4 | Monthly total | Full month aggregation |
| CT-5 | Per-project breakdown | 3 projects → correct sums |
| CT-6 | Budget threshold alert | >80% → alert |
| CT-7 | Correct pricing | Sonnet input $3/MTok, output $15/MTok |
| CT-8 | Ollama = $0 | Local model → $0.00 |

### packages/persistence — Memory Store (7 tests)

| ID | Test | Verifies |
|----|------|----------|
| MS-1 | Save creates file + updates index | File written, MEMORY.md updated |
| MS-2 | Frontmatter parsed | name, description, type |
| MS-3 | Load all memories | Memory[] with metadata |
| MS-4 | Update modifies in place | Same name → replaced |
| MS-5 | Delete removes file + index | Both gone |
| MS-6 | Index under 200 lines | 50 memories → concise |
| MS-7 | Project vs global separation | Different directories |

### packages/persistence — History Store (4 tests)

| ID | Test | Verifies |
|----|------|----------|
| HS-1 | Record command | Saved with timestamp + project |
| HS-2 | Search by prefix | Partial match works |
| HS-3 | Deduplication | Same 3x → latest timestamp only |
| HS-4 | Max entries limit | Oldest evicted |

---

## Integration Tests (20 tests)

These hit real filesystem + SQLite but mock LLM providers with deterministic responses.

| ID | Test | Verifies |
|----|------|----------|
| I-1 | Full turn: file read | User asks → file_read → content → LLM summarizes |
| I-2 | Full turn: file edit | User asks → file_edit → file modified on disk |
| I-3 | Full turn: shell | User asks → shell → output → LLM interprets |
| I-4 | Multi-tool turn | grep + file_read in sequence → both execute |
| I-5 | Permission flow: approved | Standard trust + new command → prompt → approve → runs |
| I-6 | Permission flow: denied | Deny → not run → LLM gets "denied" |
| I-7 | Config cascade | Global + project + env → correct precedence |
| I-8 | OMNIGEN.md in system prompt | Instructions text in system message |
| I-9 | Session round-trip | Create → 5 messages → close → resume → all present |
| I-10 | Cost tracking through turn | Mock tokens → correct USD in tracker |
| I-11 | Memory write + recall | Save → new session → loaded |
| I-12 | Skill invocation E2E | Install mock skill → invoke → restricted tools |
| I-13 | Hook lifecycle | Register hook → run tool → hook fired |
| I-14 | MCP integration | Mock stdio server → tools found → call works |
| I-15 | Provider switch mid-session | Anthropic → OpenAI mock → conversation continues |
| I-16 | Context compaction | Fill to 80% → compaction → reduced + coherent |
| I-17 | `omnigen init` structure | Creates .omnigen/ with correct files |
| I-18 | Undo reverts change | Edit → undo → file restored |
| I-19 | History search | 10 commands → search → matches |
| I-20 | Parallel tool execution | 3 reads at once → all parallel → results together |

---

## E2E Tests (20 tests)

Full CLI binary spawned against mock LLM HTTP server.

| ID | Test | Verifies |
|----|------|----------|
| E-1 | One-shot: text only | `omnigen "hello"` → response → exit 0 |
| E-2 | One-shot: with tools | `omnigen "list files"` → glob → file list → exit 0 |
| E-3 | Headless mode | `--headless` → stdout only, no TUI escape codes |
| E-4 | JSON output | `--format json` → valid JSON on stdout |
| E-5 | Autonomous mode | `--autonomous` → no prompts, runs |
| E-6 | Model flag | `--model gpt-4o` → sent to OpenAI mock |
| E-7 | Provider flag | `--provider ollama` → sent to Ollama |
| E-8 | Missing API key | No keys → clear error message |
| E-9 | `init` empty dir | Creates .omnigen/ + OMNIGEN.md |
| E-10 | `init` existing project | Doesn't overwrite existing config |
| E-11 | `model list` | Lists from all providers |
| E-12 | `cost summary` | Per-project breakdown from SQLite |
| E-13 | `session list` | Recent sessions with metadata |
| E-14 | `skill list` | Installed skills |
| E-15 | `--version` | Prints version, < 500ms |
| E-16 | `migrate --from claude` | Copies skills, memory, instructions |
| E-17 | `migrate --from copilot` | Copies MCP config, instructions |
| E-18 | Invalid config | Malformed → clear error |
| E-19 | Provider API error | Mock 500 → user-friendly message |
| E-20 | Ctrl+C shutdown | SIGINT → session saved, clean exit |

---

## Provider Contract Tests (10 x 7 adapters = 70 runs)

Every adapter must pass the same suite for uniform behavior:

| ID | Test | Verifies |
|----|------|----------|
| PC-1 | Simple text completion | Non-empty text response |
| PC-2 | Streaming yields 2+ chunks | Not buffered into one |
| PC-3 | Tool call round-trip | Provide tool → called → result → response |
| PC-4 | Multi-tool call | 3 tools → 2 used → processed |
| PC-5 | Token usage reported | Non-zero input/output |
| PC-6 | Invalid API key error | AuthenticationError |
| PC-7 | Model not found error | ModelNotFoundError |
| PC-8 | Timeout handling | TimeoutError after limit |
| PC-9 | Empty tool list | Succeeds without tool fields |
| PC-10 | Long conversation | 50 messages → all sent |

**Adapters:** Anthropic, OpenAI, Google, Ollama, Azure, Bedrock, OpenAI-Compatible

---

## Test Infrastructure

### Mock LLM Server (`e2e/fixtures/mock-llm-server.ts`)
- Express server mimicking Anthropic/OpenAI/Google APIs
- Configurable responses: text, tool calls, errors, slow
- Records all requests for assertion
- SSE streaming support

### Test Config (`e2e/fixtures/test-config/`)
- `~/.omnigen/` with known config + credentials
- `.omnigen/` project config with overrides
- `OMNIGEN.md` with test instructions
- Pre-populated SQLite databases

### Test Utilities (`e2e/fixtures/helpers.ts`)
- `createTestSession()` — scaffold temp dir with config
- `runOmnigen(args, opts)` — spawn CLI, capture stdout/stderr/exit
- `mockProvider(responses)` — start mock HTTP, return URL
- `cleanupTestDir()` — remove temp files

---

## Test Count Summary

| Category | Count |
|----------|-------|
| Unit: config | 12 |
| Unit: providers | 20 |
| Unit: agent loop | 14 |
| Unit: context manager | 5 |
| Unit: model router | 6 |
| Unit: tools | 28 |
| Unit: permissions | 10 |
| Unit: skills | 7 |
| Unit: plugins | 6 |
| Unit: hooks | 8 |
| Unit: MCP | 7 |
| Unit: sessions | 9 |
| Unit: costs | 8 |
| Unit: memory | 7 |
| Unit: history | 4 |
| **Unit total** | **151** |
| Integration | 20 |
| E2E | 20 |
| Contract (10 x 7) | 70 |
| **Grand total** | **261** |
