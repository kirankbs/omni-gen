#!/usr/bin/env tsx

import { program } from 'commander';
import { loadConfig, loadInstructions, getOmniGenHome } from '@omni-gen/config';
import { Orchestrator } from '@omni-gen/core';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

program
  .name('omnigen')
  .description('Unified model-agnostic AI coding CLI')
  .version('0.1.0');

program
  .argument('[prompt]', 'Prompt to run in one-shot mode')
  .option('-m, --model <model>', 'Model to use')
  .option('-p, --provider <provider>', 'Provider to use')
  .option('--debug', 'Enable debug logging')
  .action(async (prompt: string | undefined, opts: { model?: string; provider?: string; debug?: boolean }) => {
    if (!prompt) {
      program.help();
      return;
    }

    const projectRoot = process.cwd();
    const globalHome = getOmniGenHome();

    const config = loadConfig({ projectRoot });
    const instructions = loadInstructions({ projectRoot, globalHome });

    if (opts.debug) {
      console.error('[debug] provider:', opts.provider ?? config.defaults.provider);
      console.error('[debug] model:', opts.model ?? config.defaults.model);
    }

    const orchestrator = new Orchestrator({ config, projectRoot, instructions });
    let hasOutput = false;

    try {
      for await (const event of orchestrator.run(prompt, { model: opts.model, provider: opts.provider })) {
        switch (event.type) {
          case 'text':
            if (event.content) {
              process.stdout.write(event.content);
              hasOutput = true;
            }
            break;
          case 'tool_call':
            console.error(`\n[tool: ${event.toolName}]`);
            break;
          case 'tool_result':
            if (event.toolResult && !event.toolResult.success) {
              console.error(`[tool error: ${event.toolResult.output}]`);
            }
            break;
          case 'error':
            console.error(`\nError: ${event.error}`);
            process.exit(1);
            break;
          case 'done':
            if (hasOutput) process.stdout.write('\n');
            break;
          case 'context_warning':
            console.error(`[context: ${Math.round(100 - (event.contextRemainingPct ?? 0))}% used]`);
            break;
        }
      }
    } catch (err) {
      console.error(`Fatal error: ${(err as Error).message}`);
      if (opts.debug) console.error((err as Error).stack);
      process.exit(1);
    }
  });

program
  .command('init')
  .description('Initialize OmniGen in the current directory')
  .option('--force', 'Overwrite existing files')
  .action((opts: { force?: boolean }) => {
    const projectRoot = process.cwd();
    const omnigenDir = join(projectRoot, '.omnigen');

    mkdirSync(join(omnigenDir, 'memory'), { recursive: true });
    mkdirSync(join(omnigenDir, 'sessions'), { recursive: true });

    const configPath = join(omnigenDir, 'config.json');
    if (!existsSync(configPath) || opts.force) {
      writeFileSync(
        configPath,
        JSON.stringify(
          {
            $schema: 'https://omnigen.dev/schemas/config.json',
            version: 1,
            defaults: { provider: 'anthropic', model: 'claude-sonnet-4-6' },
            permissions: { default_trust: 'standard' },
          },
          null,
          2,
        ) + '\n',
        'utf8',
      );
      console.log(`Created ${configPath}`);
    } else {
      console.log(`Skipped ${configPath} (exists, use --force to overwrite)`);
    }

    const instructionsPath = join(projectRoot, 'OMNIGEN.md');
    if (!existsSync(instructionsPath) || opts.force) {
      writeFileSync(
        instructionsPath,
        `# Project Instructions\n\nAdd your project-specific instructions here.\n`,
        'utf8',
      );
      console.log(`Created ${instructionsPath}`);
    } else {
      console.log(`Skipped ${instructionsPath} (exists)`);
    }

    console.log('\nOmniGen initialized. Set ANTHROPIC_API_KEY and run: omnigen "hello"');
  });

program.parse();
