import type { Message } from '@omni-gen/providers';
import type { BaseProviderAdapter } from '@omni-gen/providers';
import type { ContextManager } from './types.js';

const COMPACTION_THRESHOLD_PCT = 80;
const WARNING_THRESHOLDS = [65, 75, 85] as const;

export class DefaultContextManager implements ContextManager {
  /** Rough token estimate: ~4 chars per token */
  countTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  getContextUsedPct(messages: Message[], model: string, provider: BaseProviderAdapter): number {
    const caps = provider.capabilities(model);
    const maxTokens = caps.maxContextTokens;

    let totalChars = 0;
    for (const msg of messages) {
      if (typeof msg.content === 'string') {
        totalChars += msg.content.length;
      } else {
        for (const block of msg.content) {
          totalChars += (block.text ?? block.content ?? '').length;
        }
      }
    }

    const estimatedTokens = Math.ceil(totalChars / 4);
    return (estimatedTokens / maxTokens) * 100;
  }

  shouldCompact(pct: number): boolean {
    return pct >= COMPACTION_THRESHOLD_PCT;
  }

  getWarningLevel(pct: number): 'info' | 'warning' | 'critical' | null {
    if (pct >= WARNING_THRESHOLDS[2]) return 'critical';
    if (pct >= WARNING_THRESHOLDS[1]) return 'warning';
    if (pct >= WARNING_THRESHOLDS[0]) return 'info';
    return null;
  }
}
