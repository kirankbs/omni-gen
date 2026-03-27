import type { BaseProviderAdapter } from '@omni-gen/providers';
import type { ToolDefinition, PermissionEngine } from '@omni-gen/tools';
import type { Message, TokenUsage } from '@omni-gen/providers';

export type { Message, TokenUsage };

export type AgentEventType =
  | 'text'
  | 'thinking'
  | 'tool_call'
  | 'tool_result'
  | 'permission_request'
  | 'cost_update'
  | 'context_warning'
  | 'done'
  | 'error';

export interface AgentEvent {
  type: AgentEventType;
  content?: string;
  toolName?: string;
  toolParams?: unknown;
  toolResult?: import('@omni-gen/tools').ToolResult;
  sessionCost?: number;
  totalCost?: number;
  contextRemainingPct?: number;
  error?: string;
  usage?: TokenUsage;
}

export interface SessionContext {
  sessionId: string;
  projectRoot: string;
  provider: BaseProviderAdapter;
  model: string;
  messages: Message[];
  tools: ToolDefinition[];
  instructions: string;
  permissions: PermissionEngine;
  contextManager: ContextManager;
  maxIterations: number;
}

export interface ContextManager {
  countTokens(text: string): number;
  getContextUsedPct(messages: Message[], model: string, provider: BaseProviderAdapter): number;
  shouldCompact(pct: number): boolean;
}

export interface RunOptions {
  userMessage: string;
  sessionContext: SessionContext;
  onPermissionRequest?: (tool: string, params: unknown) => Promise<boolean>;
}
