export type PermissionLevel = 'none' | 'read' | 'write' | 'shell' | 'network';

export interface ToolResult {
  success: boolean;
  output: string;
  metadata?: Record<string, unknown>;
}

export interface ToolContext {
  workingDirectory: string;
  permissions: import('./permissions.js').PermissionEngine;
  onProgress?(update: string): void;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permissionLevel: PermissionLevel;
  execute(params: unknown, ctx: ToolContext): Promise<ToolResult>;
}
