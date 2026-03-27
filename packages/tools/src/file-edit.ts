import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import type { ToolDefinition, ToolResult, ToolContext } from './types.js';

interface FileEditParams {
  path: string;
  old_string: string;
  new_string: string;
  replace_all?: boolean;
}

export const fileEditTool: ToolDefinition = {
  name: 'file_edit',
  description: 'Surgical string replacement in a file. old_string must be unique in the file (unless replace_all is true). Fails if old_string is not found or matches multiple times without replace_all.',
  permissionLevel: 'write',
  inputSchema: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path to edit' },
      old_string: { type: 'string', description: 'Exact string to replace (must be unique)' },
      new_string: { type: 'string', description: 'Replacement string' },
      replace_all: { type: 'boolean', description: 'Replace all occurrences (default: false)' },
    },
    required: ['path', 'old_string', 'new_string'],
  },

  async execute(params: unknown, ctx: ToolContext): Promise<ToolResult> {
    const { path, old_string, new_string, replace_all = false } = params as FileEditParams;
    const resolvedPath = resolve(ctx.workingDirectory, path);
    // Prevent directory traversal — reject paths outside workingDirectory
    if (!resolvedPath.startsWith(ctx.workingDirectory + '/') && resolvedPath !== ctx.workingDirectory) {
      return { success: false, output: `Access denied: path is outside working directory` };
    }

    if (!existsSync(resolvedPath)) {
      return { success: false, output: `File not found: ${path}` };
    }

    const content = readFileSync(resolvedPath, 'utf8');
    const occurrences = content.split(old_string).length - 1;

    if (occurrences === 0) {
      return { success: false, output: `String not found in ${path}` };
    }

    if (occurrences > 1 && !replace_all) {
      return {
        success: false,
        output: `String found ${occurrences} times in ${path}. Use replace_all: true to replace all occurrences, or provide more context to make it unique.`,
      };
    }

    const updated = replace_all
      ? content.split(old_string).join(new_string)
      : content.replace(old_string, new_string);

    writeFileSync(resolvedPath, updated, 'utf8');
    return {
      success: true,
      output: `Replaced ${occurrences} occurrence(s) in ${path}`,
      metadata: { path: resolvedPath, occurrences },
    };
  },
};
