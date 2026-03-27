import type { ProviderCapabilities, CompletionRequest, CompletionResponse, StreamChunk, ModelInfo } from './types.js';

export abstract class BaseProviderAdapter {
  abstract readonly id: string;
  abstract readonly displayName: string;

  abstract capabilities(model: string): ProviderCapabilities;
  abstract listModels(): Promise<ModelInfo[]>;
  abstract stream(req: CompletionRequest, model: string): AsyncIterable<StreamChunk>;
  abstract complete(req: CompletionRequest, model: string): Promise<CompletionResponse>;

  /** Rough approximation: 4 chars ≈ 1 token */
  estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}
