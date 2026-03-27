/**
 * Maps OMNIGEN_* environment variables to config overrides.
 * Also reads provider API keys from standard env var names.
 */
export interface EnvOverrides {
  model?: string;
  provider?: string;
  allowAll?: boolean;
  debug?: boolean;
  noTelemetry?: boolean;
  home?: string;
  anthropicApiKey?: string;
  openaiApiKey?: string;
  googleApiKey?: string;
  ollamaHost?: string;
}

export function readEnvOverrides(): EnvOverrides {
  const overrides: EnvOverrides = {};

  if (process.env.OMNIGEN_MODEL) overrides.model = process.env.OMNIGEN_MODEL;
  if (process.env.OMNIGEN_PROVIDER) overrides.provider = process.env.OMNIGEN_PROVIDER;
  if (process.env.OMNIGEN_ALLOW_ALL) overrides.allowAll = process.env.OMNIGEN_ALLOW_ALL === '1' || process.env.OMNIGEN_ALLOW_ALL === 'true';
  if (process.env.OMNIGEN_DEBUG) overrides.debug = process.env.OMNIGEN_DEBUG === '1' || process.env.OMNIGEN_DEBUG === 'true';
  if (process.env.OMNIGEN_NO_TELEMETRY) overrides.noTelemetry = true;
  if (process.env.OMNIGEN_HOME) overrides.home = process.env.OMNIGEN_HOME;
  if (process.env.ANTHROPIC_API_KEY) overrides.anthropicApiKey = process.env.ANTHROPIC_API_KEY;
  if (process.env.OPENAI_API_KEY) overrides.openaiApiKey = process.env.OPENAI_API_KEY;
  if (process.env.GOOGLE_API_KEY) overrides.googleApiKey = process.env.GOOGLE_API_KEY;
  if (process.env.OLLAMA_HOST) overrides.ollamaHost = process.env.OLLAMA_HOST;

  return overrides;
}

/** Resolve the omnigen home directory. */
export function getOmniGenHome(): string {
  return process.env.OMNIGEN_HOME ?? `${process.env.HOME ?? process.env.USERPROFILE ?? '/tmp'}/.omnigen`;
}
