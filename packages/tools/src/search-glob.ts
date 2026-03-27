import { readdirSync, statSync, existsSync } from 'fs';
import { join, relative } from 'path';
import type { ToolDefinition, ToolResult, ToolContext } from './types.js';

interface SearchGlobParams {
  pattern: string;
  path?: string;
}

export const searchGlobTool: ToolDefinition = {
  name: 'search_glob',
  description: 'Find files by glob pattern, sorted by modification time (most recent first). Supports ** for recursive matching.',
  permissionLevel: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Glob pattern (e.g. "**/*.ts", "src/**/*.test.ts")' },
      path: { type: 'string', description: 'Base directory to search from' },
    },
    required: ['pattern'],
  },

  async execute(params: unknown, ctx: ToolContext): Promise<ToolResult> {
    const { pattern, path = '.' } = params as SearchGlobParams;
    const resolvedBase = path.startsWith('/') ? path : `${ctx.workingDirectory}/${path}`;

    try {
      const matches = globMatch(resolvedBase, pattern);
      matches.sort((a, b) => {
        try {
          return statSync(b).mtimeMs - statSync(a).mtimeMs;
        } catch {
          return 0;
        }
      });

      const relativeMatches = matches.map(m => relative(ctx.workingDirectory, m));
      return {
        success: true,
        output: relativeMatches.length > 0 ? relativeMatches.join('\n') : '(no matches)',
        metadata: { count: relativeMatches.length },
      };
    } catch (err) {
      return { success: false, output: `Glob search failed: ${(err as Error).message}` };
    }
  },
};

function globMatch(baseDir: string, pattern: string): string[] {
  if (!existsSync(baseDir)) return [];

  const parts = pattern.split('/');
  const results: string[] = [];
  matchParts(baseDir, parts, 0, results);
  return results;
}

function matchParts(dir: string, parts: string[], depth: number, results: string[]): void {
  if (depth >= parts.length) return;

  const part = parts[depth];
  const isLast = depth === parts.length - 1;

  if (part === '**') {
    // Match zero or more directory levels
    if (isLast) {
      // ** at end matches all files recursively
      collectAll(dir, results);
    } else {
      // Try matching the rest from current dir
      matchParts(dir, parts, depth + 1, results);
      // Also recurse into subdirectories
      try {
        for (const entry of readdirSync(dir)) {
          const full = join(dir, entry);
          try {
            if (statSync(full).isDirectory()) {
              matchParts(full, parts, depth, results); // depth stays at **
            }
          } catch { /* skip */ }
        }
      } catch { /* skip */ }
    }
    return;
  }

  // Convert glob pattern to regex
  const regex = new RegExp('^' + part.replace(/\./g, '\\.').replace(/\*/g, '[^/]*').replace(/\?/g, '.') + '$');

  try {
    for (const entry of readdirSync(dir)) {
      if (!regex.test(entry)) continue;
      const full = join(dir, entry);
      try {
        const stat = statSync(full);
        if (isLast) {
          if (!stat.isDirectory()) results.push(full);
        } else {
          if (stat.isDirectory()) {
            matchParts(full, parts, depth + 1, results);
          }
        }
      } catch { /* skip */ }
    }
  } catch { /* skip */ }
}

function collectAll(dir: string, results: string[]): void {
  try {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      try {
        const stat = statSync(full);
        if (stat.isDirectory()) {
          collectAll(full, results);
        } else {
          results.push(full);
        }
      } catch { /* skip */ }
    }
  } catch { /* skip */ }
}
