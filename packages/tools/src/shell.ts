import { execSync } from 'child_process';
import type { ToolDefinition, ToolResult, ToolContext } from './types.js';

interface ShellParams {
  command: string;
  timeout?: number;
  workingDirectory?: string;
}

export const shellTool: ToolDefinition = {
  name: 'shell',
  description: 'Execute a bash command. Returns stdout and stderr. Has a configurable timeout (default 120s).',
  permissionLevel: 'shell',
  inputSchema: {
    type: 'object',
    properties: {
      command: { type: 'string', description: 'Bash command to execute' },
      timeout: { type: 'number', description: 'Timeout in milliseconds (default: 120000)' },
      workingDirectory: { type: 'string', description: 'Working directory for the command' },
    },
    required: ['command'],
  },

  async execute(params: unknown, ctx: ToolContext): Promise<ToolResult> {
    const { command, timeout = 120000, workingDirectory } = params as ShellParams;
    const cwd = workingDirectory ?? ctx.workingDirectory;

    try {
      const output = execSync(command, {
        cwd,
        timeout,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      return { success: true, output: output.trim() || '(no output)', metadata: { command, cwd } };
    } catch (err: unknown) {
      const execError = err as { stdout?: string; stderr?: string; status?: number };
      const stdout = execError.stdout?.trim() ?? '';
      const stderr = execError.stderr?.trim() ?? '';
      const combined = [stdout, stderr].filter(Boolean).join('\n');
      return {
        success: false,
        output: combined || `Command failed with exit code ${execError.status}`,
        metadata: { command, exitCode: execError.status },
      };
    }
  },
};
