export type TrustLevel = 'restricted' | 'standard' | 'autonomous';

export interface PermissionRule {
  tool: string;
  allow?: string[];
  deny?: string[];
  deny_paths?: string[];
  allow_domains?: string[];
}

export interface PermissionConfig {
  default_trust: TrustLevel;
  rules: PermissionRule[];
}

export class PermissionEngine {
  private config: PermissionConfig;
  private approvalCounts = new Map<string, number>();

  constructor(config: PermissionConfig = { default_trust: 'standard', rules: [] }) {
    this.config = config;
  }

  /**
   * Check whether a tool invocation is permitted.
   * Returns: 'allow' | 'deny' | 'ask'
   */
  check(tool: string, params: unknown): 'allow' | 'deny' | 'ask' {
    const rules = this.config.rules.filter(r => r.tool === tool);

    // Check deny rules first — they always win
    for (const rule of rules) {
      if (rule.deny && this.matchesPatterns(String(params), rule.deny)) {
        return 'deny';
      }
      if (rule.deny_paths && typeof params === 'object' && params !== null) {
        const path = (params as Record<string, unknown>).path as string | undefined;
        if (path && this.matchesPaths(path, rule.deny_paths)) {
          return 'deny';
        }
      }
    }

    // Autonomous: auto-allow everything (CI mode)
    if (this.config.default_trust === 'autonomous') return 'allow';

    // Check allow rules
    for (const rule of rules) {
      if (rule.allow && this.matchesPatterns(String(params), rule.allow)) {
        return 'allow';
      }
    }

    // Standard trust: no specific rule matched — caller should decide based on
    // the tool's permissionLevel (read ops typically auto-approved, write/shell ask)
    if (this.config.default_trust === 'standard') {
      return 'ask';
    }

    // Restricted: always ask
    return 'ask';
  }

  /**
   * Record a user approval. After 3 approvals for the same key,
   * the engine notes it as a candidate for auto-allow.
   */
  recordApproval(tool: string, pattern: string): void {
    const key = `${tool}:${pattern}`;
    const count = (this.approvalCounts.get(key) ?? 0) + 1;
    this.approvalCounts.set(key, count);
  }

  /** Returns patterns that have been approved 3+ times (candidates for auto-allow). */
  getAutoAllowCandidates(): Array<{ tool: string; pattern: string; count: number }> {
    const candidates: Array<{ tool: string; pattern: string; count: number }> = [];
    for (const [key, count] of this.approvalCounts) {
      if (count >= 3) {
        const [tool, ...patternParts] = key.split(':');
        candidates.push({ tool, pattern: patternParts.join(':'), count });
      }
    }
    return candidates;
  }

  private matchesPatterns(value: string, patterns: string[]): boolean {
    return patterns.some(pattern => {
      // Convert glob-like pattern to regex: * matches anything
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      return regex.test(value);
    });
  }

  private matchesPaths(path: string, patterns: string[]): boolean {
    return patterns.some(pattern => {
      // Sensitive path patterns: .env*, *.key, secrets/**
      const regex = new RegExp(
        '^' + pattern
          .replace(/\./g, '\\.')
          .replace(/\*\*/g, '.*')
          .replace(/\*/g, '[^/]*')
        + '$'
      );
      return regex.test(path);
    });
  }
}
