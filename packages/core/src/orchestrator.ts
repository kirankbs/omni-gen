import type { OmniGenConfig } from '@omni-gen/config';
import { AnthropicAdapter, ProviderRegistry } from '@omni-gen/providers';
import { createDefaultRegistry, PermissionEngine } from '@omni-gen/tools';
import { DefaultContextManager } from './context-manager.js';
import { runAgentLoop, DEFAULT_MAX_ITERATIONS } from './agent-loop.js';
import type { SessionContext, AgentEvent } from './types.js';
import { randomUUID } from 'crypto';

export interface OrchestratorOptions {
  config: OmniGenConfig;
  projectRoot?: string;
  instructions?: string;
}

/**
 * High-level orchestrator that wires together config, providers, tools, and the agent loop.
 */
export class Orchestrator {
  private config: OmniGenConfig;
  private providerRegistry: ProviderRegistry;
  private projectRoot: string;
  private instructions: string;

  constructor(opts: OrchestratorOptions) {
    this.config = opts.config;
    this.projectRoot = opts.projectRoot ?? process.cwd();
    this.instructions = opts.instructions ?? '';

    this.providerRegistry = new ProviderRegistry();

    const anthropicApiKey = this.config.providers.anthropic?.api_key
      ?? process.env.ANTHROPIC_API_KEY;
    this.providerRegistry.register(new AnthropicAdapter(anthropicApiKey));
  }

  /**
   * Run a one-shot query. Returns an async iterable of AgentEvents.
   */
  async *run(userMessage: string, overrides?: { model?: string; provider?: string }): AsyncIterable<AgentEvent> {
    const providerName = overrides?.provider ?? this.config.defaults.provider;
    const modelName = overrides?.model ?? this.config.defaults.model;

    const provider = this.providerRegistry.get(providerName);
    const toolRegistry = createDefaultRegistry();
    const permissions = new PermissionEngine({
      default_trust: this.config.permissions.default_trust,
      rules: this.config.permissions.rules,
    });
    const contextManager = new DefaultContextManager();

    const sessionContext: SessionContext = {
      sessionId: randomUUID(),
      projectRoot: this.projectRoot,
      provider,
      model: modelName,
      messages: [],
      tools: toolRegistry.list(),
      instructions: this.instructions,
      permissions,
      contextManager,
      maxIterations: DEFAULT_MAX_ITERATIONS,
    };

    yield* runAgentLoop({
      userMessage,
      sessionContext,
      onPermissionRequest: async (_tool, _params) => {
        // Default: auto-approve in orchestrator (UI layer handles prompting)
        return true;
      },
    });
  }
}
