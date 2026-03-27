import { describe, it, expect } from 'vitest';
import { OmniGenConfigSchema } from './schema.js';

describe('OmniGenConfigSchema', () => {
  it('parses empty object with all defaults', () => {
    const result = OmniGenConfigSchema.parse({});
    expect(result.version).toBe(1);
    expect(result.defaults.provider).toBe('anthropic');
    expect(result.defaults.model).toBe('claude-sonnet-4-6');
    expect(result.defaults.temperature).toBe(0.0);
    expect(result.defaults.max_tokens).toBe(16384);
    expect(result.permissions.default_trust).toBe('standard');
    expect(result.routing.enabled).toBe(true);
    expect(result.ui.theme).toBe('dark');
    expect(result.telemetry.remote).toBe(false);
  });

  it('allows partial overrides', () => {
    const result = OmniGenConfigSchema.parse({
      defaults: { model: 'gpt-4o', provider: 'openai' },
    });
    expect(result.defaults.model).toBe('gpt-4o');
    expect(result.defaults.provider).toBe('openai');
    expect(result.defaults.temperature).toBe(0.0); // default preserved
  });

  it('rejects invalid trust level', () => {
    expect(() =>
      OmniGenConfigSchema.parse({ permissions: { default_trust: 'superuser' } })
    ).toThrow();
  });

  it('passes through unknown keys', () => {
    const result = OmniGenConfigSchema.parse({ customField: 'value' });
    expect((result as Record<string, unknown>).customField).toBe('value');
  });

  it('validates temperature range', () => {
    expect(() =>
      OmniGenConfigSchema.parse({ defaults: { temperature: 3.0 } })
    ).toThrow();
    expect(() =>
      OmniGenConfigSchema.parse({ defaults: { temperature: -0.1 } })
    ).toThrow();
  });
});
