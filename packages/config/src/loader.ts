import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { OmniGenConfigSchema, OmniGenConfig } from './schema.js';
import { readEnvOverrides, getOmniGenHome, EnvOverrides } from './env.js';

const DEFAULT_CONFIG: OmniGenConfig = OmniGenConfigSchema.parse({});

/**
 * Load config with layered resolution:
 * CLI flags > env vars > project .omnigen/config.json > global ~/.omnigen/config.json > defaults
 */
export function loadConfig(opts: {
  projectRoot?: string;
  cliOverrides?: Partial<OmniGenConfig>;
} = {}): OmniGenConfig {
  const globalHome = getOmniGenHome();
  const envOverrides = readEnvOverrides();

  // Layer 1: defaults (from Zod schema defaults)
  let config: OmniGenConfig = { ...DEFAULT_CONFIG };

  // Layer 2: global config
  const globalConfigPath = join(globalHome, 'config.json');
  if (existsSync(globalConfigPath)) {
    try {
      const raw = JSON.parse(readFileSync(globalConfigPath, 'utf8'));
      const parsed = OmniGenConfigSchema.safeParse(raw);
      if (parsed.success) {
        config = mergeConfigs(config, parsed.data);
      } else {
        console.warn('[omni-gen] Global config parse warnings:', parsed.error.format());
        config = mergeConfigs(config, raw as Partial<OmniGenConfig>);
      }
    } catch (err) {
      console.warn('[omni-gen] Could not read global config:', err);
    }
  }

  // Layer 3: project config
  if (opts.projectRoot) {
    const projectConfigPath = join(opts.projectRoot, '.omnigen', 'config.json');
    if (existsSync(projectConfigPath)) {
      try {
        const raw = JSON.parse(readFileSync(projectConfigPath, 'utf8'));
        const parsed = OmniGenConfigSchema.safeParse(raw);
        if (parsed.success) {
          config = mergeConfigs(config, parsed.data);
        } else {
          console.warn('[omni-gen] Project config parse warnings:', parsed.error.format());
          config = mergeConfigs(config, raw as Partial<OmniGenConfig>);
        }
      } catch (err) {
        console.warn('[omni-gen] Could not read project config:', err);
      }
    }
  }

  // Layer 4: env var overrides
  config = applyEnvOverrides(config, envOverrides);

  // Layer 5: CLI overrides (highest priority)
  if (opts.cliOverrides) {
    config = mergeConfigs(config, opts.cliOverrides);
  }

  return config;
}

function mergeConfigs(base: OmniGenConfig, override: Partial<OmniGenConfig>): OmniGenConfig {
  return {
    ...base,
    ...override,
    defaults: { ...base.defaults, ...(override.defaults ?? {}) },
    providers: { ...base.providers, ...(override.providers ?? {}) },
    routing: {
      ...base.routing,
      ...(override.routing ?? {}),
      rules: { ...base.routing.rules, ...(override.routing?.rules ?? {}) },
    },
    permissions: {
      ...base.permissions,
      ...(override.permissions ?? {}),
      rules: override.permissions?.rules ?? base.permissions.rules,
    },
    ui: { ...base.ui, ...(override.ui ?? {}) },
    cost: { ...base.cost, ...(override.cost ?? {}) },
    telemetry: { ...base.telemetry, ...(override.telemetry ?? {}) },
  };
}

function applyEnvOverrides(config: OmniGenConfig, env: EnvOverrides): OmniGenConfig {
  const updated = { ...config };

  if (env.model) {
    updated.defaults = { ...updated.defaults, model: env.model };
  }
  if (env.provider) {
    updated.defaults = { ...updated.defaults, provider: env.provider };
  }
  if (env.allowAll) {
    updated.permissions = { ...updated.permissions, default_trust: 'autonomous' };
  }
  if (env.anthropicApiKey) {
    updated.providers = {
      ...updated.providers,
      anthropic: { ...updated.providers.anthropic, api_key: env.anthropicApiKey },
    };
  }
  if (env.openaiApiKey) {
    updated.providers = {
      ...updated.providers,
      openai: { ...updated.providers.openai, api_key: env.openaiApiKey },
    };
  }
  if (env.googleApiKey) {
    updated.providers = {
      ...updated.providers,
      google: { ...updated.providers.google, api_key: env.googleApiKey },
    };
  }
  if (env.ollamaHost) {
    updated.providers = {
      ...updated.providers,
      ollama: { ...updated.providers.ollama, base_url: env.ollamaHost },
    };
  }

  return updated;
}
