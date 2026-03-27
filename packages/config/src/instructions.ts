import { readFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';

export interface InstructionSource {
  path: string;
  content: string;
  priority: number; // lower number = higher priority
}

/**
 * Load and merge OMNIGEN.md instructions from all sources.
 * Merge order (highest → lowest priority):
 * 1. Project OMNIGEN.md (priority 10)
 * 2. .github/omnigen-instructions/*.md team-level (priority 20)
 * 3. Global ~/.omnigen/OMNIGEN.md (priority 30)
 */
export function loadInstructions(opts: {
  projectRoot: string;
  globalHome: string;
}): string {
  const sources: InstructionSource[] = [];

  // Global OMNIGEN.md (lowest priority)
  const globalPath = join(opts.globalHome, 'OMNIGEN.md');
  if (existsSync(globalPath)) {
    sources.push({
      path: globalPath,
      content: readFileSync(globalPath, 'utf8'),
      priority: 30,
    });
  }

  // Team-level instructions
  const teamDir = join(opts.projectRoot, '.github', 'omnigen-instructions');
  if (existsSync(teamDir)) {
    try {
      const files = readdirSync(teamDir)
        .filter(f => f.endsWith('.md'))
        .sort();
      for (const file of files) {
        const filePath = join(teamDir, file);
        sources.push({
          path: filePath,
          content: readFileSync(filePath, 'utf8'),
          priority: 20,
        });
      }
    } catch {
      // Directory unreadable — skip silently
    }
  }

  // Project OMNIGEN.md (highest priority)
  const projectPath = join(opts.projectRoot, 'OMNIGEN.md');
  if (existsSync(projectPath)) {
    sources.push({
      path: projectPath,
      content: readFileSync(projectPath, 'utf8'),
      priority: 10,
    });
  }

  if (sources.length === 0) return '';

  // Sort ascending by priority number → highest priority content first
  sources.sort((a, b) => a.priority - b.priority);
  return sources
    .map(s => s.content.trim())
    .filter(Boolean)
    .join('\n\n---\n\n');
}

/** Parse OMNIGEN.md content — returns as-is for system prompt injection. */
export function parseInstructions(content: string): string {
  return content.trim();
}
