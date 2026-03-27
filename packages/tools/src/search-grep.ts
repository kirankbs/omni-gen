import { execFileSync } from 'child_process';
import type { ToolDefinition, ToolResult, ToolContext } from './types.js';

interface SearchGrepParams {
  pattern: string;
  path?: string;
  glob?: string;
  type?: string;
  output_mode?: 'content' | 'files_with_matches' | 'count';
  case_insensitive?: boolean;
  context?: number;
  head_limit?: number;
}

export const searchGrepTool: ToolDefinition = {
  name: 'search_grep',
  description: 'Search file contents using ripgrep (rg). Supports regex patterns, file type filtering, and context lines. Respects .gitignore by default.',
  permissionLevel: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Regex pattern to search for' },
      path: { type: 'string', description: 'Directory or file to search in' },
      glob: { type: 'string', description: 'Glob pattern to filter files (e.g. "*.ts")' },
      type: { type: 'string', description: 'File type (e.g. "js", "py", "rust")' },
      output_mode: { type: 'string', enum: ['content', 'files_with_matches', 'count'], description: 'Output format' },
      case_insensitive: { type: 'boolean', description: 'Case insensitive search' },
      context: { type: 'number', description: 'Lines of context before and after match' },
      head_limit: { type: 'number', description: 'Limit output to first N lines' },
    },
    required: ['pattern'],
  },

  async execute(params: unknown, ctx: ToolContext): Promise<ToolResult> {
    const {
      pattern,
      path = '.',
      glob,
      type,
      output_mode = 'content',
      case_insensitive = false,
      context,
      head_limit = 250,
    } = params as SearchGrepParams;

    const resolvedPath = path.startsWith('/') ? path : `${ctx.workingDirectory}/${path}`;

    const args: string[] = [];

    if (case_insensitive) args.push('-i');
    if (glob) args.push('--glob', glob);
    if (type) args.push('--type', type);
    if (context) args.push('-C', String(context));

    if (output_mode === 'files_with_matches') {
      args.push('-l');
    } else if (output_mode === 'count') {
      args.push('-c');
    } else {
      args.push('-n'); // show line numbers
    }

    args.push('--', pattern, resolvedPath);

    try {
      const output = execFileSync('rg', args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
      const lines = output.split('\n');
      const limited = head_limit > 0 ? lines.slice(0, head_limit).join('\n') : output;
      return { success: true, output: limited || '(no matches)', metadata: { matches: lines.length - 1 } };
    } catch (err: unknown) {
      const execError = err as { status?: number; stdout?: string };
      // rg exits with code 1 when no matches — that's not an error
      if (execError.status === 1) {
        return { success: true, output: '(no matches)' };
      }
      return { success: false, output: `Search failed: ${(err as Error).message}` };
    }
  },
};
