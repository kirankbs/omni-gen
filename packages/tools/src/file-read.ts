import { readFileSync, existsSync, statSync } from 'fs';
import { resolve } from 'path';
import type { ToolDefinition, ToolResult, ToolContext } from './types.js';

interface FileReadParams {
  path: string;
  offset?: number;
  limit?: number;
}

export const fileReadTool: ToolDefinition = {
  name: 'file_read',
  description: 'Read a file from the filesystem. Returns file contents with line numbers. Use offset and limit to read large files in chunks.',
  permissionLevel: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Absolute or relative file path' },
      offset: { type: 'number', description: 'Line number to start reading from (1-indexed)' },
      limit: { type: 'number', description: 'Maximum number of lines to read' },
    },
    required: ['path'],
  },

  async execute(params: unknown, ctx: ToolContext): Promise<ToolResult> {
    const { path, offset, limit } = params as FileReadParams;

    const resolvedPath = resolve(ctx.workingDirectory, path);
    // Prevent directory traversal — reject paths outside workingDirectory
    if (!resolvedPath.startsWith(ctx.workingDirectory + '/') && resolvedPath !== ctx.workingDirectory) {
      return { success: false, output: `Access denied: path is outside working directory` };
    }

    if (!existsSync(resolvedPath)) {
      return { success: false, output: `File not found: ${path}` };
    }

    const stat = statSync(resolvedPath);
    if (stat.isDirectory()) {
      return { success: false, output: `${path} is a directory, not a file` };
    }

    try {
      const content = readFileSync(resolvedPath, 'utf8');
      const lines = content.split('\n');

      const startLine = Math.max(0, (offset ?? 1) - 1);
      const endLine = limit ? startLine + limit : lines.length;
      const selectedLines = lines.slice(startLine, endLine);

      // Format with line numbers like cat -n
      const numbered = selectedLines.map((line, i) => {
        const lineNum = startLine + i + 1;
        return `${String(lineNum).padStart(6)}\t${line}`;
      });

      return {
        success: true,
        output: numbered.join('\n'),
        metadata: { path: resolvedPath, totalLines: lines.length, readLines: selectedLines.length },
      };
    } catch (err) {
      return { success: false, output: `Error reading file: ${(err as Error).message}` };
    }
  },
};
