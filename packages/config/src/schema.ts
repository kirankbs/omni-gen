import { z } from 'zod';

export const ProviderConfigSchema = z.object({
  api_key_env: z.string().optional(),
  api_key: z.string().optional(),
  base_url: z.string().url().optional(),
  default_model: z.string().optional(),
}).passthrough();

export const RoutingConfigSchema = z.object({
  enabled: z.boolean().default(true),
  rules: z.object({
    default: z.string().default('anthropic:claude-sonnet-4-6'),
    simple: z.string().default('anthropic:claude-haiku-4-5'),
    complex: z.string().default('anthropic:claude-opus-4-6'),
    offline: z.string().default('ollama:qwen2.5-coder:32b'),
  }).default({}),
}).default({});

export const PermissionsConfigSchema = z.object({
  default_trust: z.enum(['restricted', 'standard', 'autonomous']).default('standard'),
  rules: z.array(z.object({
    tool: z.string(),
    allow: z.array(z.string()).optional(),
    deny: z.array(z.string()).optional(),
    deny_paths: z.array(z.string()).optional(),
    allow_domains: z.array(z.string()).optional(),
  })).default([]),
}).default({});

export const UIConfigSchema = z.object({
  theme: z.enum(['dark', 'light']).default('dark'),
  status_bar: z.boolean().default(true),
  show_cost: z.boolean().default(true),
  show_context_pct: z.boolean().default(true),
  show_model: z.boolean().default(true),
}).default({});

export const CostConfigSchema = z.object({
  monthly_budget_usd: z.number().positive().nullable().default(null),
  alert_threshold_pct: z.number().min(0).max(100).default(80),
}).default({});

export const TelemetryConfigSchema = z.object({
  local: z.boolean().default(true),
  remote: z.boolean().default(false),
}).default({});

export const DefaultsConfigSchema = z.object({
  provider: z.string().default('anthropic'),
  model: z.string().default('claude-sonnet-4-6'),
  temperature: z.number().min(0).max(2).default(0.0),
  max_tokens: z.number().positive().int().default(16384),
}).default({});

export const OmniGenConfigSchema = z.object({
  $schema: z.string().optional(),
  version: z.literal(1).default(1),
  defaults: DefaultsConfigSchema,
  providers: z.record(z.string(), ProviderConfigSchema).default({}),
  routing: RoutingConfigSchema,
  permissions: PermissionsConfigSchema,
  ui: UIConfigSchema,
  cost: CostConfigSchema,
  telemetry: TelemetryConfigSchema,
}).passthrough();

export type OmniGenConfig = z.infer<typeof OmniGenConfigSchema>;
export type ProviderConfig = z.infer<typeof ProviderConfigSchema>;
export type PermissionsConfig = z.infer<typeof PermissionsConfigSchema>;
export type RoutingConfig = z.infer<typeof RoutingConfigSchema>;
