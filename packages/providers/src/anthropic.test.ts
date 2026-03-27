import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnthropicAdapter } from './anthropic.js';
import { ProviderRegistry } from './registry.js';
import type { Message } from './types.js';

describe('AnthropicAdapter', () => {
  it('returns capabilities for known model', () => {
    const adapter = new AnthropicAdapter('test-key');
    const caps = adapter.capabilities('claude-sonnet-4-6');
    expect(caps.streaming).toBe(true);
    expect(caps.toolUse).toBe(true);
    expect(caps.maxContextTokens).toBe(200000);
    expect(caps.costPerInputToken).toBe(0.000003);
    expect(caps.costPerOutputToken).toBe(0.000015);
  });

  it('returns correct capabilities for claude-opus-4-6', () => {
    const adapter = new AnthropicAdapter('test-key');
    const caps = adapter.capabilities('claude-opus-4-6');
    expect(caps.maxOutputTokens).toBe(32000);
    expect(caps.costPerInputToken).toBe(0.000015);
    expect(caps.costPerOutputToken).toBe(0.000075);
  });

  it('returns default capabilities for unknown model', () => {
    const adapter = new AnthropicAdapter('test-key');
    const caps = adapter.capabilities('unknown-model');
    expect(caps.streaming).toBe(true);
    expect(caps.maxContextTokens).toBe(200000);
    expect(caps.maxOutputTokens).toBe(8192);
    expect(caps.costPerInputToken).toBe(0.000003);
  });

  it('lists hardcoded models', async () => {
    const adapter = new AnthropicAdapter('test-key');
    const models = await adapter.listModels();
    expect(models).toHaveLength(3);
    expect(models[0].id).toBe('claude-opus-4-6');
    expect(models[1].id).toBe('claude-sonnet-4-6');
    expect(models[2].id).toBe('claude-haiku-4-5');
  });

  it('estimates token count', () => {
    const adapter = new AnthropicAdapter('test-key');
    expect(adapter.estimateTokens('hello')).toBe(2); // ceil(5/4)
    expect(adapter.estimateTokens('hello world')).toBe(3); // ceil(11/4)
  });

  describe('translateMessages', () => {
    it('translates simple string user message', () => {
      const adapter = new AnthropicAdapter('test-key');
      const messages: Message[] = [
        { role: 'user', content: 'Hello!' },
      ];
      const translated = adapter.translateMessages(messages);
      expect(translated).toHaveLength(1);
      expect(translated[0]).toEqual({ role: 'user', content: 'Hello!' });
    });

    it('skips system role messages', () => {
      const adapter = new AnthropicAdapter('test-key');
      const messages: Message[] = [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: 'Hi' },
      ];
      const translated = adapter.translateMessages(messages);
      expect(translated).toHaveLength(1);
      expect(translated[0].role).toBe('user');
    });

    it('translates assistant message with tool calls', () => {
      const adapter = new AnthropicAdapter('test-key');
      const messages: Message[] = [
        {
          role: 'assistant',
          content: 'Let me check that.',
          toolCalls: [{ id: 'tc1', name: 'read_file', input: { path: '/foo' } }],
        },
      ];
      const translated = adapter.translateMessages(messages);
      expect(translated).toHaveLength(1);
      expect(translated[0].role).toBe('assistant');
      const content = translated[0].content as Array<{ type: string; text?: string; id?: string; name?: string }>;
      expect(content).toHaveLength(2);
      expect(content[0]).toEqual({ type: 'text', text: 'Let me check that.' });
      expect(content[1].type).toBe('tool_use');
      expect(content[1].id).toBe('tc1');
      expect(content[1].name).toBe('read_file');
    });

    it('translates user message with tool_result content blocks', () => {
      const adapter = new AnthropicAdapter('test-key');
      const messages: Message[] = [
        {
          role: 'user',
          content: [
            { type: 'tool_result', toolUseId: 'tc1', content: 'file contents here' },
          ],
        },
      ];
      const translated = adapter.translateMessages(messages);
      expect(translated).toHaveLength(1);
      const content = translated[0].content as Array<{ type: string; tool_use_id?: string; content?: string }>;
      expect(content[0].type).toBe('tool_result');
      expect(content[0].tool_use_id).toBe('tc1');
      expect(content[0].content).toBe('file contents here');
    });

    it('omits assistant message with empty content and no tool calls', () => {
      const adapter = new AnthropicAdapter('test-key');
      const messages: Message[] = [
        { role: 'assistant', content: '' },
      ];
      const translated = adapter.translateMessages(messages);
      expect(translated).toHaveLength(0);
    });
  });
});

describe('ProviderRegistry', () => {
  it('registers and retrieves provider', () => {
    const registry = new ProviderRegistry();
    const adapter = new AnthropicAdapter('test-key');
    registry.register(adapter);
    expect(registry.get('anthropic')).toBe(adapter);
  });

  it('throws for unregistered provider', () => {
    const registry = new ProviderRegistry();
    expect(() => registry.get('openai')).toThrow('Provider not registered: openai');
  });

  it('error message lists available providers', () => {
    const registry = new ProviderRegistry();
    registry.register(new AnthropicAdapter('key'));
    expect(() => registry.get('openai')).toThrow('Available: anthropic');
  });

  it('has() returns true for registered provider', () => {
    const registry = new ProviderRegistry();
    registry.register(new AnthropicAdapter('key'));
    expect(registry.has('anthropic')).toBe(true);
    expect(registry.has('openai')).toBe(false);
  });

  it('lists all providers', () => {
    const registry = new ProviderRegistry();
    registry.register(new AnthropicAdapter('key'));
    expect(registry.list()).toHaveLength(1);
    expect(registry.list()[0].id).toBe('anthropic');
  });

  it('overwrites registration for same id', () => {
    const registry = new ProviderRegistry();
    const a1 = new AnthropicAdapter('key1');
    const a2 = new AnthropicAdapter('key2');
    registry.register(a1);
    registry.register(a2);
    expect(registry.list()).toHaveLength(1);
    expect(registry.get('anthropic')).toBe(a2);
  });
});
