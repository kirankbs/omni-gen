import { describe, it, expect, vi } from 'vitest';
import { runAgentLoop } from './agent-loop.js';
import { DefaultContextManager } from './context-manager.js';
import { PermissionEngine } from '@omni-gen/tools';
import type { SessionContext } from './types.js';
import type { BaseProviderAdapter } from '@omni-gen/providers';

function makeSession(overrides: Partial<SessionContext> = {}): SessionContext {
  const mockProvider = {
    id: 'mock',
    displayName: 'Mock',
    capabilities: () => ({
      streaming: false,
      toolUse: true,
      vision: false,
      maxContextTokens: 100000,
      maxOutputTokens: 4096,
      costPerInputToken: 0.000001,
      costPerOutputToken: 0.000001,
    }),
    listModels: async () => [],
    complete: vi.fn(),
    stream: vi.fn(),
    estimateTokens: (text: string) => Math.ceil(text.length / 4),
  } as unknown as BaseProviderAdapter;

  return {
    sessionId: 'test-session',
    projectRoot: '/tmp',
    provider: mockProvider,
    model: 'test-model',
    messages: [],
    tools: [],
    instructions: '',
    permissions: new PermissionEngine({ default_trust: 'autonomous', rules: [] }),
    contextManager: new DefaultContextManager(),
    maxIterations: 10,
    ...overrides,
  };
}

describe('runAgentLoop', () => {
  it('yields text and done for simple text response', async () => {
    const session = makeSession();
    (session.provider.complete as ReturnType<typeof vi.fn>).mockResolvedValue({
      content: 'Hello, world!',
      toolCalls: undefined,
      usage: { inputTokens: 10, outputTokens: 5 },
      model: 'test-model',
      stopReason: 'end_turn',
    });

    const events = [];
    for await (const event of runAgentLoop({ userMessage: 'Hi', sessionContext: session })) {
      events.push(event);
    }

    expect(events.find(e => e.type === 'text')?.content).toBe('Hello, world!');
    expect(events.find(e => e.type === 'done')).toBeDefined();
    expect(events.find(e => e.type === 'error')).toBeUndefined();
  });

  it('executes tool calls and feeds results back', async () => {
    const mockTool = {
      name: 'mock_tool',
      description: 'A mock tool',
      inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      permissionLevel: 'read' as const,
      execute: vi.fn().mockResolvedValue({ success: true, output: 'tool output' }),
    };

    const session = makeSession({ tools: [mockTool] });
    const completeMock = session.provider.complete as ReturnType<typeof vi.fn>;

    // First call: returns tool use
    completeMock.mockResolvedValueOnce({
      content: '',
      toolCalls: [{ id: 'tc-1', name: 'mock_tool', input: { query: 'test' } }],
      usage: { inputTokens: 10, outputTokens: 5 },
      model: 'test-model',
      stopReason: 'tool_use',
    });

    // Second call: returns text after tool result
    completeMock.mockResolvedValueOnce({
      content: 'Done with tool',
      toolCalls: undefined,
      usage: { inputTokens: 20, outputTokens: 10 },
      model: 'test-model',
      stopReason: 'end_turn',
    });

    const events = [];
    for await (const event of runAgentLoop({ userMessage: 'Use the tool', sessionContext: session })) {
      events.push(event);
    }

    expect(events.find(e => e.type === 'tool_call')?.toolName).toBe('mock_tool');
    expect(events.find(e => e.type === 'tool_result')?.toolResult?.output).toBe('tool output');
    expect(events.find(e => e.type === 'text')?.content).toBe('Done with tool');
    expect(mockTool.execute).toHaveBeenCalledOnce();
  });

  it('denies tool calls when permission engine returns deny', async () => {
    const mockTool = {
      name: 'shell',
      description: 'Shell',
      inputSchema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
      permissionLevel: 'shell' as const,
      execute: vi.fn(),
    };

    const permissions = new PermissionEngine({
      default_trust: 'restricted',
      rules: [{ tool: 'shell', deny: ['rm *'] }],
    });

    const session = makeSession({ tools: [mockTool], permissions });
    const completeMock = session.provider.complete as ReturnType<typeof vi.fn>;

    completeMock.mockResolvedValueOnce({
      content: '',
      toolCalls: [{ id: 'tc-1', name: 'shell', input: 'rm -rf /' }],
      usage: { inputTokens: 10, outputTokens: 5 },
      model: 'test-model',
      stopReason: 'tool_use',
    });

    completeMock.mockResolvedValueOnce({
      content: 'Okay',
      toolCalls: undefined,
      usage: { inputTokens: 10, outputTokens: 5 },
      model: 'test-model',
      stopReason: 'end_turn',
    });

    const events = [];
    for await (const event of runAgentLoop({ userMessage: 'Delete everything', sessionContext: session })) {
      events.push(event);
    }

    expect(mockTool.execute).not.toHaveBeenCalled();
    const result = events.find(e => e.type === 'tool_result');
    expect(result?.toolResult?.success).toBe(false);
    expect(result?.toolResult?.output).toContain('Permission denied');
  });

  it('stops after max iterations', async () => {
    const mockTool = {
      name: 'infinite_tool',
      description: 'Always calls itself',
      inputSchema: { type: 'object', properties: {} },
      permissionLevel: 'none' as const,
      execute: vi.fn().mockResolvedValue({ success: true, output: 'ok' }),
    };

    const session = makeSession({ tools: [mockTool], maxIterations: 3 });
    const completeMock = session.provider.complete as ReturnType<typeof vi.fn>;

    // Always return a tool call — forces iteration until max
    completeMock.mockResolvedValue({
      content: '',
      toolCalls: [{ id: 'tc-1', name: 'infinite_tool', input: {} }],
      usage: { inputTokens: 5, outputTokens: 2 },
      model: 'test-model',
      stopReason: 'tool_use',
    });

    const events = [];
    for await (const event of runAgentLoop({ userMessage: 'Loop', sessionContext: session })) {
      events.push(event);
    }

    const errorEvent = events.find(e => e.type === 'error');
    expect(errorEvent).toBeDefined();
    expect(errorEvent?.error).toContain('Max iterations');
  });
});

describe('DefaultContextManager', () => {
  it('estimates token count', () => {
    const cm = new DefaultContextManager();
    expect(cm.countTokens('hello world')).toBe(3); // 11 chars / 4 ≈ 3
  });

  it('detects when compaction is needed', () => {
    const cm = new DefaultContextManager();
    expect(cm.shouldCompact(79)).toBe(false);
    expect(cm.shouldCompact(80)).toBe(true);
    expect(cm.shouldCompact(95)).toBe(true);
  });
});
