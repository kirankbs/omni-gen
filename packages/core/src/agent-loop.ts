import type { BaseProviderAdapter, Message, ToolCall, ContentBlock } from '@omni-gen/providers';
import type { ToolContext } from '@omni-gen/tools';
import type { AgentEvent, SessionContext, RunOptions } from './types.js';

export const DEFAULT_MAX_ITERATIONS = 25;

/**
 * Single-turn agent loop for Phase 1.
 *
 * Flow: user message → send to LLM → if tool_use: execute tools → send results back → iterate
 * Stops when: LLM returns end_turn (no tools), max iterations reached, or error.
 */
export async function* runAgentLoop(opts: RunOptions): AsyncIterable<AgentEvent> {
  const { userMessage, sessionContext, onPermissionRequest } = opts;
  const { provider, model, tools, permissions, contextManager, maxIterations } = sessionContext;

  // Add user message to history
  const messages: Message[] = [
    ...sessionContext.messages,
    { role: 'user', content: userMessage, metadata: { timestamp: Date.now() } },
  ];

  let iterations = 0;

  while (iterations < maxIterations) {
    iterations++;

    // Check context usage
    const ctxPct = contextManager.getContextUsedPct(messages, model, provider);
    if (ctxPct >= 65) {
      yield { type: 'context_warning', contextRemainingPct: 100 - ctxPct };
    }

    // Call the LLM
    let response;
    try {
      response = await provider.complete(
        {
          messages,
          tools: tools.length > 0
            ? tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))
            : undefined,
          systemPrompt: sessionContext.instructions || undefined,
          maxTokens: provider.capabilities(model).maxOutputTokens,
        },
        model,
      );
    } catch (err) {
      yield { type: 'error', error: `LLM call failed: ${(err as Error).message}` };
      return;
    }

    // Emit text content
    if (response.content) {
      yield { type: 'text', content: response.content };
    }

    // Track token usage
    if (response.usage) {
      yield { type: 'cost_update', usage: response.usage };
    }

    // If no tool calls, we're done
    if (!response.toolCalls || response.toolCalls.length === 0) {
      // Sync session messages from local messages array (which already has the user message)
      // and append the assistant response
      const assistantMsg: Message = {
        role: 'assistant',
        content: response.content,
        toolCalls: response.toolCalls,
        metadata: { timestamp: Date.now(), tokens: response.usage },
      };
      sessionContext.messages = [...messages, assistantMsg];
      yield { type: 'done' };
      return;
    }

    // Add assistant message with tool calls to messages
    messages.push({
      role: 'assistant',
      content: response.content || '',
      toolCalls: response.toolCalls,
      metadata: { timestamp: Date.now(), tokens: response.usage },
    });

    // Execute each tool call
    const toolResults: ContentBlock[] = [];

    for (const toolCall of response.toolCalls) {
      yield { type: 'tool_call', toolName: toolCall.name, toolParams: toolCall.input };

      // Check if tool exists
      const toolDef = tools.find(t => t.name === toolCall.name);
      if (!toolDef) {
        const errResult = { toolUseId: toolCall.id, type: 'tool_result' as const, content: `Unknown tool: ${toolCall.name}`, isError: true };
        toolResults.push(errResult);
        yield { type: 'tool_result', toolName: toolCall.name, toolResult: { success: false, output: `Unknown tool: ${toolCall.name}` } };
        continue;
      }

      // Permission check
      const permCheck = permissions.check(toolCall.name, toolCall.input);
      if (permCheck === 'deny') {
        const errResult = { toolUseId: toolCall.id, type: 'tool_result' as const, content: `Permission denied for tool: ${toolCall.name}`, isError: true };
        toolResults.push(errResult);
        yield { type: 'tool_result', toolName: toolCall.name, toolResult: { success: false, output: 'Permission denied' } };
        continue;
      }

      if (permCheck === 'ask' && onPermissionRequest) {
        yield { type: 'permission_request', toolName: toolCall.name, toolParams: toolCall.input };
        const approved = await onPermissionRequest(toolCall.name, toolCall.input);
        if (!approved) {
          const errResult = { toolUseId: toolCall.id, type: 'tool_result' as const, content: `User denied permission for tool: ${toolCall.name}`, isError: true };
          toolResults.push(errResult);
          yield { type: 'tool_result', toolName: toolCall.name, toolResult: { success: false, output: 'User denied' } };
          continue;
        }
        permissions.recordApproval(toolCall.name, String(toolCall.input));
      }

      // Execute the tool
      const toolCtx: ToolContext = {
        workingDirectory: sessionContext.projectRoot,
        permissions,
      };

      let result;
      try {
        result = await toolDef.execute(toolCall.input, toolCtx);
      } catch (err) {
        result = { success: false, output: `Tool execution error: ${(err as Error).message}` };
      }

      yield { type: 'tool_result', toolName: toolCall.name, toolResult: result };

      toolResults.push({
        type: 'tool_result',
        toolUseId: toolCall.id,
        content: result.output,
        isError: !result.success,
      });
    }

    // Add tool results as user message
    messages.push({
      role: 'user',
      content: toolResults,
      metadata: { timestamp: Date.now() },
    });
  }

  yield { type: 'error', error: `Max iterations (${maxIterations}) reached` };
}
