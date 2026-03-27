import Anthropic from '@anthropic-ai/sdk';
import { BaseProviderAdapter } from './base-adapter.js';
import type {
  ProviderCapabilities,
  CompletionRequest,
  CompletionResponse,
  StreamChunk,
  ModelInfo,
  Message,
  ToolDefinition,
  ToolCall,
} from './types.js';

const MODEL_CAPABILITIES: Record<string, Partial<ProviderCapabilities>> = {
  'claude-opus-4-6': {
    maxContextTokens: 200000,
    maxOutputTokens: 32000,
    costPerInputToken: 0.000015,
    costPerOutputToken: 0.000075,
  },
  'claude-sonnet-4-6': {
    maxContextTokens: 200000,
    maxOutputTokens: 16000,
    costPerInputToken: 0.000003,
    costPerOutputToken: 0.000015,
  },
  'claude-haiku-4-5': {
    maxContextTokens: 200000,
    maxOutputTokens: 8000,
    costPerInputToken: 0.0000008,
    costPerOutputToken: 0.000004,
  },
};

const DEFAULT_CAPABILITIES: ProviderCapabilities = {
  streaming: true,
  toolUse: true,
  vision: true,
  maxContextTokens: 200000,
  maxOutputTokens: 8192,
  costPerInputToken: 0.000003,
  costPerOutputToken: 0.000015,
};

export class AnthropicAdapter extends BaseProviderAdapter {
  readonly id = 'anthropic';
  readonly displayName = 'Anthropic';

  private client: Anthropic;

  constructor(apiKey?: string) {
    super();
    this.client = new Anthropic({ apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY });
  }

  capabilities(model: string): ProviderCapabilities {
    const known = MODEL_CAPABILITIES[model] ?? {};
    return { ...DEFAULT_CAPABILITIES, ...known };
  }

  async listModels(): Promise<ModelInfo[]> {
    return [
      { id: 'claude-opus-4-6', displayName: 'Claude Opus 4.6', contextTokens: 200000, outputTokens: 32000 },
      { id: 'claude-sonnet-4-6', displayName: 'Claude Sonnet 4.6', contextTokens: 200000, outputTokens: 16000 },
      { id: 'claude-haiku-4-5', displayName: 'Claude Haiku 4.5', contextTokens: 200000, outputTokens: 8000 },
    ];
  }

  async complete(req: CompletionRequest, model: string): Promise<CompletionResponse> {
    const response = await this.client.messages.create({
      model,
      max_tokens: req.maxTokens ?? 8192,
      temperature: req.temperature ?? 0,
      system: req.systemPrompt,
      messages: this.translateMessages(req.messages),
      tools: req.tools ? this.translateTools(req.tools) : undefined,
      stop_sequences: req.stopSequences,
    });

    const toolCalls: ToolCall[] = [];
    let textContent = '';

    for (const block of response.content) {
      if (block.type === 'text') {
        textContent += block.text;
      } else if (block.type === 'tool_use') {
        toolCalls.push({ id: block.id, name: block.name, input: block.input });
      }
    }

    return {
      content: textContent,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
      model: response.model,
      stopReason: response.stop_reason ?? 'end_turn',
    };
  }

  async *stream(req: CompletionRequest, model: string): AsyncIterable<StreamChunk> {
    const stream = this.client.messages.stream({
      model,
      max_tokens: req.maxTokens ?? 8192,
      temperature: req.temperature ?? 0,
      system: req.systemPrompt,
      messages: this.translateMessages(req.messages),
      tools: req.tools ? this.translateTools(req.tools) : undefined,
      stop_sequences: req.stopSequences,
    });

    // Track in-progress tool use blocks (index -> {id, name, accumulated input json})
    const toolBlocks = new Map<number, { id: string; name: string; inputJson: string }>();
    let inputTokens = 0;

    for await (const event of stream) {
      if (event.type === 'message_start') {
        inputTokens = event.message.usage.input_tokens;
      } else if (event.type === 'content_block_start') {
        if (event.content_block.type === 'tool_use') {
          toolBlocks.set(event.index, {
            id: event.content_block.id,
            name: event.content_block.name,
            inputJson: '',
          });
        }
      } else if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          yield { type: 'text', content: event.delta.text };
        } else if (event.delta.type === 'input_json_delta') {
          const block = toolBlocks.get(event.index);
          if (block) block.inputJson += event.delta.partial_json;
        }
      } else if (event.type === 'content_block_stop') {
        const block = toolBlocks.get(event.index);
        if (block) {
          let input: unknown = {};
          try {
            input = JSON.parse(block.inputJson || '{}');
          } catch {
            input = {};
          }
          yield { type: 'tool_use', toolCall: { id: block.id, name: block.name, input } };
          toolBlocks.delete(event.index);
        }
      } else if (event.type === 'message_delta' && event.usage) {
        yield {
          type: 'done',
          usage: { inputTokens, outputTokens: event.usage.output_tokens },
        };
      }
    }
  }

  translateMessages(messages: Message[]): Anthropic.MessageParam[] {
    const result: Anthropic.MessageParam[] = [];

    for (const msg of messages) {
      if (msg.role === 'system') continue;

      if (msg.role === 'user') {
        if (typeof msg.content === 'string') {
          result.push({ role: 'user', content: msg.content });
        } else {
          const content: Anthropic.ContentBlockParam[] = [];
          for (const block of msg.content) {
            if (block.type === 'text' && block.text) {
              content.push({ type: 'text', text: block.text });
            } else if (block.type === 'tool_result' && block.toolUseId) {
              content.push({
                type: 'tool_result',
                tool_use_id: block.toolUseId,
                content: block.content ?? '',
                is_error: block.isError,
              });
            }
          }
          if (content.length > 0) {
            result.push({ role: 'user', content });
          }
        }
      } else if (msg.role === 'assistant') {
        const content: Anthropic.ContentBlockParam[] = [];
        if (typeof msg.content === 'string' && msg.content) {
          content.push({ type: 'text', text: msg.content });
        }
        if (msg.toolCalls) {
          for (const tc of msg.toolCalls) {
            content.push({
              type: 'tool_use',
              id: tc.id,
              name: tc.name,
              input: tc.input as Record<string, unknown>,
            });
          }
        }
        if (content.length > 0) {
          result.push({ role: 'assistant', content });
        }
      }
    }

    return result;
  }

  private translateTools(tools: ToolDefinition[]): Anthropic.Tool[] {
    return tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
    }));
  }
}
