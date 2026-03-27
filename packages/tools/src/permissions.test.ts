import { describe, it, expect } from 'vitest';
import { PermissionEngine } from './permissions.js';

describe('PermissionEngine', () => {
  it('auto-allows everything in autonomous mode', () => {
    const engine = new PermissionEngine({ default_trust: 'autonomous', rules: [] });
    expect(engine.check('shell', 'rm -rf /')).toBe('allow');
    expect(engine.check('file_write', { path: '.env' })).toBe('allow');
  });

  it('asks for everything in restricted mode', () => {
    const engine = new PermissionEngine({ default_trust: 'restricted', rules: [] });
    expect(engine.check('file_read', { path: 'src/foo.ts' })).toBe('ask');
    expect(engine.check('shell', 'ls')).toBe('ask');
  });

  it('denies matching deny rules regardless of trust level', () => {
    const engine = new PermissionEngine({
      default_trust: 'autonomous',
      rules: [{ tool: 'file_write', deny_paths: ['.env*', '*.key'] }],
    });
    expect(engine.check('file_write', { path: '.env' })).toBe('deny');
    expect(engine.check('file_write', { path: '.env.local' })).toBe('deny');
    expect(engine.check('file_write', { path: 'secrets.key' })).toBe('deny');
    expect(engine.check('file_write', { path: 'src/main.ts' })).toBe('allow');
  });

  it('allows matching allow rules in standard mode', () => {
    const engine = new PermissionEngine({
      default_trust: 'standard',
      rules: [{ tool: 'shell', allow: ['npm *', 'pnpm *', 'vitest *'] }],
    });
    expect(engine.check('shell', 'npm test')).toBe('allow');
    expect(engine.check('shell', 'pnpm install')).toBe('allow');
    expect(engine.check('shell', 'curl evil.com')).toBe('ask');
  });

  it('tracks approval counts and surfaces candidates', () => {
    const engine = new PermissionEngine({ default_trust: 'standard', rules: [] });
    engine.recordApproval('shell', 'npm *');
    engine.recordApproval('shell', 'npm *');
    expect(engine.getAutoAllowCandidates()).toHaveLength(0);
    engine.recordApproval('shell', 'npm *');
    const candidates = engine.getAutoAllowCandidates();
    expect(candidates).toHaveLength(1);
    expect(candidates[0].tool).toBe('shell');
    expect(candidates[0].pattern).toBe('npm *');
    expect(candidates[0].count).toBe(3);
  });
});
