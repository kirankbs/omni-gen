# OmniGen — Unified Model-Agnostic AI Coding CLI

## What This Is
A CLI agent that replaces Claude Code CLI and GitHub Copilot CLI with a single, provider-agnostic tool.
Uses `.omnigen/` for all config, `OMNIGEN.md` for instructions. Works with any LLM subscription.

## Implementation Plan
See `.planning/PLAN.md` for the full implementation plan with phased breakdown.
See `.planning/REQUIREMENTS.md` for detailed requirements and feature parity matrix.
See `.planning/TESTS.md` for comprehensive unit + integration + E2E test cases.
See `.planning/ARCHITECTURE.md` for architecture design and key interfaces.

## Dev Setup
- TypeScript monorepo (pnpm workspaces)
- Node.js 20+
- `pnpm install && pnpm build`
- `pnpm test` (vitest)

## Git Conventions
- Worktree-based development under `.worktrees/`
- Kebab-case branch names, under 50 chars
- No AI attribution in commits
