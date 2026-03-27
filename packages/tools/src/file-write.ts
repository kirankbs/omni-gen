import { writeFileSync, mkdirSync } from 'fs';
import { dirname, resolve } from 'path';
import type { ToolDefinition, ToolResult, ToolContext } from './types.js';

interface FileWriteParams {
  path: string;
  content: string;
}

export const fileWriteTool: ToolDefinition = {
  name: 'file_write',
  description: 'Write content to a file. Creates the file and intermediate directories if needed. Overwrites existing files.',
  permissionLevel: 'write',
  inputSchema: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path to write to' },
      content: { type: 'string', description: 'Content to write' },
    },
    required: ['path', 'content'],
  },

  async execute(params: unknown, ctx: ToolContext): Promise<ToolResult> {
    const { path, content } = params as FileWriteParams;
    const resolvedPath = resolve(ctx.workingDirectory, path);
    // Prevent directory traversal — reject paths outside workingDirectory
    if (!resolvedPath.startsWith(ctx.workingDirectory + '/') && resolvedPath !== ctx.workingDirectory) {
      return { success: false, output: `Access denied: path is outside working directory` };
    }

    try {
      mkdirSync(dirname(resolvedPath), { recursive: true });
      writeFileSync(resolvedPath, content, 'utf8');
      return {
        success: true,
        output: `Written ${content.length} bytes to ${path}`,
        metadata: { path: resolvedPath, bytes: content.length },
      };
    } catch (err) {
      return { success: false, output: `Error writing file: ${(err as Error).message}` };
    }
  },
};
