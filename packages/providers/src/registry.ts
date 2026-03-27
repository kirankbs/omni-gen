import type { BaseProviderAdapter } from './base-adapter.js';

export class ProviderRegistry {
  private readonly adapters = new Map<string, BaseProviderAdapter>();

  register(adapter: BaseProviderAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): BaseProviderAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) {
      throw new Error(`Provider not registered: ${id}. Available: ${[...this.adapters.keys()].join(', ')}`);
    }
    return adapter;
  }

  has(id: string): boolean {
    return this.adapters.has(id);
  }

  list(): BaseProviderAdapter[] {
    return [...this.adapters.values()];
  }
}
