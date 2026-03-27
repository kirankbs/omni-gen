export * from './types.js';
export * from './permissions.js';
export * from './registry.js';
export * from './file-read.js';
export * from './file-write.js';
export * from './file-edit.js';
export * from './search-grep.js';
export * from './search-glob.js';
export * from './shell.js';

// Convenience: create a default registry with all built-in tools
import { ToolRegistry } from './registry.js';
import { fileReadTool } from './file-read.js';
import { fileWriteTool } from './file-write.js';
import { fileEditTool } from './file-edit.js';
import { searchGrepTool } from './search-grep.js';
import { searchGlobTool } from './search-glob.js';
import { shellTool } from './shell.js';

export function createDefaultRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  registry.register(fileReadTool);
  registry.register(fileWriteTool);
  registry.register(fileEditTool);
  registry.register(searchGrepTool);
  registry.register(searchGlobTool);
  registry.register(shellTool);
  return registry;
}
