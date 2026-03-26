# OmniGen Architecture

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLI / TUI Layer                          │
│   ink (React for CLI) + commander.js for headless/CI mode       │
│   Slash commands: /model /cost /plan /compact /delegate /undo   │
├─────────────────────────────────────────────────────────────────┤
│                        Orchestrator                             │
│   Agent Loop: interpret → select tools → execute → observe      │
│   ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│   │ Model    │ │ Parallel │ │ Context  │ │ Cost Tracker     │ │
│   │ Router   │ │ Agent    │ │ Manager  │ │ (real-time $/tk) │ │
│   │          │ │ Pool     │ │ (window) │ │                  │ │
│   └──────────┘ └──────────┘ └──────────┘ └──────────────────┘ │
├─────────────────────────────────────────────────────────────────┤
│                     Provider Adapters                           │
│   Anthropic │ OpenAI │ Google │ Ollama │ Bedrock │ Azure       │
│   Common: stream() complete() listModels() capabilities()      │
├─────────────────────────────────────────────────────────────────┤
│                      Tool System                                │
│   read │ write │ edit │ grep │ glob │ shell │ git │ web │ mcp  │
│   Permission engine: trust levels + pattern matching            │
├─────────────────────────────────────────────────────────────────┤
│                    Extension Layer                               │
│   Skills (SKILL.md) │ Plugins (plugin.json) │ Hooks │ MCP      │
├─────────────────────────────────────────────────────────────────┤
│                   Persistence Layer                              │
│   Sessions (SQLite) │ Memory (md) │ Plans │ Tasks │ Costs (db) │
└─────────────────────────────────────────────────────────────────┘
```

## Directory Structures

### Global: `~/.omnigen/`

```
~/.omnigen/
├── config.json              # Global settings
├── credentials.json         # API keys (encrypted or env var refs)
├── keybindings.json         # TUI keybindings
├── models.json              # Model registry + routing rules + aliases
├── OMNIGEN.md               # Global user instructions
├── skills/                  # Installed skills (git repos with SKILL.md)
├── plugins/
│   ├── installed.json
│   ├── cache/
│   └── marketplaces.json
├── hooks/
│   ├── session-start/
│   ├── pre-tool/
│   ├── post-tool/
│   └── session-end/
├── memory/
│   ├── MEMORY.md            # Index
│   └── *.md                 # Individual memories
├── mcp/
│   ├── servers.json
│   └── credentials/
├── sessions/
│   └── sessions.db          # SQLite
├── history.db               # SQLite: command history
├── costs.db                 # SQLite: token/cost tracking
├── plans/
├── tasks/
├── agents/                  # Custom agent definitions
├── cache/
├── debug/
└── telemetry/
    └── events.db
```

### Project: `.omnigen/` + `OMNIGEN.md`

```
project-root/
├── OMNIGEN.md               # Project instructions (teams commit this)
├── .omnigen/
│   ├── config.json          # Project overrides
│   ├── permissions.json     # Tool/path permission rules
│   ├── hooks/
│   ├── skills/
│   ├── mcp/
│   │   └── servers.json
│   ├── sessions/
│   ├── plans/
│   ├── tasks/
│   └── memory/
│       ├── MEMORY.md
│       └── *.md
```

### Instruction Merge Order (highest priority first)

1. CLI flags / env vars
2. `OMNIGEN.md` at project root
3. `.omnigen/config.json` project overrides
4. `.github/omnigen-instructions/*.md` (team-level)
5. `~/.omnigen/OMNIGEN.md` global instructions
6. Active skill/plugin instructions

## Key Interfaces

### Provider Adapter

```typescript
interface ProviderCapabilities {
  streaming: boolean;
  toolUse: boolean;
  vision: boolean;
  maxContextTokens: number;
  maxOutputTokens: number;
  costPerInputToken: number;   // USD
  costPerOutputToken: number;  // USD
}

interface StreamChunk {
  type: 'text' | 'tool_use' | 'thinking' | 'done' | 'error';
  content?: string;
  toolCall?: ToolCall;
  usage?: TokenUsage;
}

interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

interface CompletionRequest {
  messages: Message[];
  tools?: ToolDefinition[];
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  stopSequences?: string[];
}

abstract class BaseProviderAdapter {
  abstract readonly id: string;
  abstract readonly displayName: string;

  abstract capabilities(model: string): ProviderCapabilities;
  abstract listModels(): Promise<ModelInfo[]>;
  abstract stream(req: CompletionRequest): AsyncIterable<StreamChunk>;
  abstract complete(req: CompletionRequest): Promise<CompletionResponse>;

  // Each adapter handles its own format translation
  abstract translateMessages(msgs: Message[]): unknown;
  abstract translateTools(tools: ToolDefinition[]): unknown;
}
```

### Tool Definition

```typescript
interface ToolDefinition {
  name: string;
  description: string;
  parameters: z.ZodSchema;
  permissionLevel: 'none' | 'read' | 'write' | 'shell' | 'network';
  execute(params: unknown, ctx: ToolContext): Promise<ToolResult>;
}

interface ToolContext {
  workingDirectory: string;
  permissions: PermissionEngine;
  session: SessionState;
  onProgress?(update: string): void;
}

interface ToolResult {
  success: boolean;
  output: string;
  metadata?: Record<string, unknown>;
}
```

### Agent Loop Events

```typescript
type AgentEvent =
  | { type: 'text'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool_call'; tool: string; params: unknown }
  | { type: 'tool_result'; tool: string; result: ToolResult }
  | { type: 'permission_request'; tool: string; resolve: (ok: boolean) => void }
  | { type: 'model_switch'; from: string; to: string }
  | { type: 'cost_update'; session: number; total: number }
  | { type: 'context_warning'; remainingPct: number }
  | { type: 'done' };
```

### Session and Message Types

```typescript
interface SessionContext {
  sessionId: string;
  projectRoot: string;
  provider: BaseProviderAdapter;
  model: string;
  messages: Message[];
  tools: ToolDefinition[];
  instructions: string;
  permissions: PermissionEngine;
  costTracker: CostTracker;
  contextManager: ContextManager;
}

interface Message {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | ContentBlock[];
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
  metadata?: {
    model?: string;
    provider?: string;
    tokens?: TokenUsage;
    timestamp: number;
  };
}
```

## Permission Engine

Three trust levels with pattern learning:

| Level | Behavior |
|-------|----------|
| **restricted** | Ask for every write/shell/network |
| **standard** | Auto-approve reads; ask for writes/shell within patterns; deny rest |
| **autonomous** | Auto-approve everything in patterns (CI/CD mode) |

Pattern learning: approve a command 3 times → offers to auto-allow it.

```json
{
  "trust_level": "standard",
  "rules": [
    { "tool": "shell", "allow": ["npm *", "pnpm *", "vitest *"] },
    { "tool": "file_write", "deny_paths": [".env*", "*.key", "secrets/**"] },
    { "tool": "web_fetch", "allow_domains": ["github.com", "npmjs.com"] }
  ]
}
```

## Model Router

Auto-selects cheapest capable model. Config in `~/.omnigen/models.json`:

```json
{
  "routing": {
    "default": "anthropic:claude-sonnet-4-6",
    "simple": "anthropic:claude-haiku-4-5",
    "complex": "anthropic:claude-opus-4-6",
    "offline": "ollama:qwen2.5-coder:32b"
  },
  "aliases": {
    "fast": "anthropic:claude-haiku-4-5",
    "smart": "anthropic:claude-opus-4-6",
    "cheap": "ollama:llama3.3:70b"
  }
}
```

## Cost Tracking

Real-time in status bar. SQLite for aggregation:

```sql
CREATE TABLE cost_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  project_path TEXT,
  provider TEXT,
  model TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_usd REAL,
  timestamp INTEGER
);
CREATE INDEX idx_cost_project ON cost_events(project_path, timestamp);
CREATE INDEX idx_cost_session ON cost_events(session_id);
```

## Session Storage

```sql
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  project_path TEXT,
  provider TEXT,
  model TEXT,
  started_at INTEGER,
  ended_at INTEGER,
  total_input_tokens INTEGER,
  total_output_tokens INTEGER,
  total_cost_usd REAL,
  summary TEXT
);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT REFERENCES sessions(id),
  role TEXT,
  content TEXT,
  model TEXT,
  tokens_in INTEGER,
  tokens_out INTEGER,
  timestamp INTEGER
);
```

## Configuration Schema

### `~/.omnigen/config.json`

```json
{
  "$schema": "https://omnigen.dev/schemas/config.json",
  "version": 1,
  "defaults": {
    "provider": "anthropic",
    "model": "claude-sonnet-4-6",
    "temperature": 0.0,
    "max_tokens": 16384
  },
  "providers": {
    "anthropic": {
      "api_key_env": "ANTHROPIC_API_KEY",
      "default_model": "claude-sonnet-4-6"
    },
    "openai": {
      "api_key_env": "OPENAI_API_KEY",
      "default_model": "gpt-4o"
    },
    "ollama": {
      "base_url": "http://localhost:11434",
      "default_model": "qwen2.5-coder:32b"
    }
  },
  "routing": {
    "enabled": true,
    "rules": {
      "default": "anthropic:claude-sonnet-4-6",
      "simple": "anthropic:claude-haiku-4-5",
      "complex": "anthropic:claude-opus-4-6",
      "offline": "ollama:qwen2.5-coder:32b"
    }
  },
  "permissions": {
    "default_trust": "standard"
  },
  "ui": {
    "theme": "dark",
    "status_bar": true,
    "show_cost": true,
    "show_context_pct": true,
    "show_model": true
  },
  "cost": {
    "monthly_budget_usd": null,
    "alert_threshold_pct": 80
  },
  "telemetry": {
    "local": true,
    "remote": false
  }
}
```

## Feature Parity Matrix

| Feature | Claude Code | Copilot CLI | OmniGen |
|---------|:-----------:|:-----------:|:-------:|
| Multi-provider | No | 3 models | 6+ providers |
| Mid-session switch | No | Yes | Yes + context preservation |
| Tool use | 10+ tools | Yes | 10 built-in + MCP + plugins |
| Surgical file edit | Yes | Yes | Yes + undo stack |
| Permissions | Per-tool ask | Patterns + yolo | Trust levels + learning |
| Skills | SKILL.md | Yes | SKILL.md + typed params |
| Plugins | Marketplace | Marketplace | Git-based decentralized |
| Hooks | JS | JS | TS-first, typed I/O |
| MCP servers | stdio + http | http | stdio + http + SSE |
| Sessions | JSON | SQLite | SQLite (indexed) |
| Memory | md + index | None | md + index |
| Cost tracking | None | None | Real-time per session/project/month |
| Model routing | None | None | Auto by complexity |
| Parallel agents | Via skills | Background | First-class /delegate |
| Context monitoring | Hooks | Built-in | Built-in + status bar |
| Headless/CI | Yes | Yes | First-class |
| Session export | No | No | JSON export/import |
| Offline | No | No | Ollama adapter |
| Budget alerts | No | No | Monthly budget + alerts |
| Migration | N/A | N/A | From both CLIs |
