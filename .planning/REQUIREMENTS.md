# OmniGen Requirements

## R1: Provider Agnosticism

### R1.1 Multiple LLM Providers
- Support Anthropic (Messages API), OpenAI (Chat Completions), Google Gemini, Ollama (local), AWS Bedrock, Azure OpenAI
- Generic OpenAI-compatible adapter for LM Studio, Together AI, Groq, etc.
- Auto-detect available providers from environment variables

### R1.2 Mid-Session Provider/Model Switching
- Switch model or provider mid-conversation without losing context
- Provider-neutral message format (Message[]) translated per-adapter
- Cache tokens lost on switch but conversation history preserved

### R1.3 Model Routing
- Auto-select cheapest model capable of handling the task
- Complexity heuristic: simple edits → haiku, architecture → opus
- User aliases: "fast", "smart", "cheap" → configurable model mappings
- Manual override always available via `/model` or `--model`

### R1.4 Offline Operation
- Works with Ollama for fully local/air-gapped operation
- Configurable offline fallback in routing rules

## R2: Unified Configuration

### R2.1 Directory Structure
- Global config: `~/.omnigen/`
- Project config: `.omnigen/` at project root
- Instructions: `OMNIGEN.md` at project root (replaces CLAUDE.md, copilot-instructions.md)

### R2.2 Layered Config Resolution
- Priority: CLI flags > env vars > project config > global config > defaults
- Zod schema validation with clear error messages on invalid config
- Unknown keys warn but don't crash (forward compatibility)

### R2.3 Instruction System
- `OMNIGEN.md` loaded as system prompt
- Merge order: CLI flags → project OMNIGEN.md → project .omnigen/config → team .github/omnigen-instructions/ → global OMNIGEN.md → skill/plugin instructions
- Team-level instructions in `.github/omnigen-instructions/*.md`

### R2.4 Migration from Existing Tools
- `omnigen migrate --from claude` imports from `~/.claude/`
- `omnigen migrate --from copilot` imports from `~/.copilot/`
- Handles: instructions, skills, memory, hooks, MCP config, settings

## R3: Core Agent Loop

### R3.1 Conversation Management
- Multi-turn conversations with full message history
- Single-turn (one-shot) mode: `omnigen "prompt"` → respond → exit
- System prompt includes merged OMNIGEN.md + active skill instructions

### R3.2 Tool Use
- LLM requests tools → permission check → execute → feed result back
- Parallel tool calls when LLM requests multiple independent tools
- Sequential tool chains (tool A result informs tool B call)
- Max iteration limit to prevent infinite loops (configurable, default 25)

### R3.3 Context Management
- Token counting per provider/model (approximate, within 10% of actual)
- Auto-compaction when context exceeds 80% of model's limit
- Manual compaction via `/compact`
- Context warnings: info (65%), warning (75%), critical (85%)

### R3.4 Error Handling
- Malformed tool calls from LLM → error sent back, LLM retries
- Tool execution errors → error result to LLM, loop continues
- Provider API errors → retry with backoff (429), clear user message (500)
- Network timeout → configurable timeout, clear error

## R4: Tool System

### R4.1 Built-in Tools (10)
| Tool | Permission Level | Description |
|------|-----------------|-------------|
| `file_read` | read | Read file with line numbers, offset, limit |
| `file_write` | write | Create/overwrite files, creates intermediate dirs |
| `file_edit` | write | Surgical string replacement (unique match required) |
| `search_grep` | read | ripgrep wrapper: regex, glob filter, .gitignore |
| `search_glob` | read | Fast pattern matching, sorted by modification time |
| `shell` | shell | Bash execution with timeout, stderr capture |
| `git` | write | Status, diff, commit, log, branch operations |
| `web_fetch` | network | HTTP GET with domain allowlist |
| `web_search` | network | Pluggable search backend |
| `mcp_bridge` | varies | Proxy MCP server tools into registry |

### R4.2 Permission Engine
- Three trust levels: restricted, standard, autonomous
- Pattern matching: `npm *` matches `npm test`, `npm install`
- Path patterns: `src/**` matches nested files
- Domain allowlist for web operations
- Deny rules override allow rules
- Pattern learning: 3 approvals → offer to auto-allow
- Permission state persists in `.omnigen/permissions.json`

### R4.3 Undo/Rewind
- File edit undo: restore file to pre-edit state
- Conversation rewind: roll back to earlier message point

## R5: Extension System

### R5.1 Skills
- SKILL.md manifest with frontmatter: name, version, description, parameters, allowed-tools
- Installed as git repos under `~/.omnigen/skills/` or `.omnigen/skills/`
- Invoked via `/skill-name` or `omnigen skill run <name>`
- Run as restricted sub-agents with only declared tools
- Typed parameters with validation
- Project skills override global skills with same name

### R5.2 Plugins
- Git-based decentralized marketplace (no central registry)
- `plugin.json` manifest: name, version, entry, hooks, tools, instructions
- Install: `omnigen plugin add <git-url>`
- Plugins can register custom tools and hooks
- Plugin instructions injected into system prompt

### R5.3 Hooks
- Lifecycle events: session_start, pre_tool, post_tool, session_end
- TypeScript-first with typed input/output
- Pre-tool hooks can: block execution, modify params, inject context
- Post-tool hooks receive tool result
- Hook errors don't crash session (logged + continued)
- Hook timeout: 5s default, killed if exceeded
- Execution order: global hooks first, then project hooks

### R5.4 MCP (Model Context Protocol)
- stdio and HTTP SSE transports
- Server auto-start on session init (configurable)
- Tools from MCP servers appear in tool registry transparently
- Credential storage per-server in `mcp/credentials/`
- Server crash: error returned, auto-restart attempted

## R6: Persistence

### R6.1 Sessions (SQLite)
- Session metadata: id, project, provider, model, timestamps, cost totals
- Full message history with per-message token counts
- Resume any session by ID
- List sessions filtered by project, sorted by recency
- Export session as JSON, import from JSON

### R6.2 Memory (Markdown)
- MEMORY.md index file (under 200 lines)
- Individual memory files with frontmatter: name, description, type
- Memory types: user, feedback, project, reference
- Project memory in `.omnigen/memory/`, global in `~/.omnigen/memory/`
- Create, update, delete operations

### R6.3 Cost Tracking (SQLite)
- Record every LLM call: provider, model, tokens in/out, USD cost
- Query: per-session, per-project, per-day, per-month
- Real-time display in TUI status bar
- Budget alerts: monthly budget + configurable threshold %
- Ollama calls recorded as $0.00

### R6.4 History (SQLite)
- All user inputs with timestamp and project
- Prefix search for autocomplete
- Deduplication (same command → update timestamp)
- Configurable max entries

## R7: User Interface

### R7.1 Interactive TUI (ink)
- Chat interface for conversation
- Status bar: model | cost | context% | provider
- Tool output rendering with syntax highlighting
- Permission confirmation prompts
- Model picker (interactive switcher)
- Cost dashboard (detailed breakdown)
- Diff view for file changes

### R7.2 Headless Mode
- `--headless` flag: no TUI, stdout only
- `--autonomous` flag: no permission prompts
- `--format json` flag: structured JSON output
- Exit code: 0 success, 1 failure
- Designed for CI/CD pipelines

### R7.3 IDE Integration
- WebSocket server for editor extensions
- Protocol for: send message, receive events, tool results
- Multiple concurrent IDE connections

### R7.4 Keybindings
- Configurable keybindings in `~/.omnigen/keybindings.json`
- Vim-compatible defaults (j/k, ctrl+n/p)
- 15 contexts: global, chat, autocomplete, settings, confirmation, etc.

## R8: CLI Interface

### R8.1 Shell Commands
- `omnigen` — interactive TUI
- `omnigen "prompt"` — one-shot mode
- `omnigen init` — initialize project
- `omnigen config`, `omnigen model`, `omnigen provider` — management
- `omnigen resume`, `omnigen session` — session management
- `omnigen skill`, `omnigen plugin`, `omnigen mcp` — extensions
- `omnigen cost` — cost tracking
- `omnigen plan`, `omnigen task` — planning
- `omnigen migrate` — import from other CLIs

### R8.2 Environment Variables
- `OMNIGEN_HOME` — override config location
- `OMNIGEN_MODEL` — override model
- `OMNIGEN_PROVIDER` — override provider
- `OMNIGEN_ALLOW_ALL` — CI mode (skip prompts)
- `OMNIGEN_DEBUG` — debug logging
- `OMNIGEN_NO_TELEMETRY` — disable telemetry
- Provider keys: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY`, `OLLAMA_HOST`

## R9: Non-Functional Requirements

### R9.1 Performance
- Startup time: < 500ms to first prompt
- Tool execution: no added overhead beyond actual operation
- SQLite queries: < 10ms for common operations

### R9.2 Reliability
- SQLite WAL mode for concurrent safety
- Session auto-save on crash/interrupt
- Graceful SIGINT handling: save state, clean exit

### R9.3 Security
- No API keys in plain text config (env var refs or keychain)
- Deny rules for sensitive paths (.env, *.key, secrets/)
- Domain allowlists for web operations
- No telemetry sent remotely by default

### R9.4 Extensibility
- All systems pluggable: providers, tools, skills, plugins, hooks
- Clean package boundaries (each package independently importable)
- Typed interfaces at all boundaries
