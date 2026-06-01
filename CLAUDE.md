# Repository Guidelines

- Repo: https://github.com/virattt/dexter
- Dexter is a CLI-based AI agent for deep financial research, built with TypeScript, Ink (React for CLI), and LangChain.

## Project Structure

- Source code: `src/`
  - Agent core: `src/agent/` (agent loop, prompts, scratchpad, compaction, token counting, tool executor, types)
  - CLI interface: `src/cli.tsx` (Ink/React), entry point: `src/index.tsx`
  - Components: `src/components/` (Ink UI components)
  - Controllers: `src/controllers/` (agent runner, model selection, input history)
  - Gateway: `src/gateway/` (WhatsApp integration: channels, routing, sessions, group chat)
  - Memory: `src/memory/` (persistent memory: database, embeddings, indexer, search, store)
  - Cron: `src/cron/` (scheduled job executor and store)
  - Model/LLM: `src/model/llm.ts` (multi-provider LLM abstraction)
  - Providers: `src/providers.ts` (canonical provider registry — single source of truth)
  - Tools: `src/tools/` (all registered tools)
    - Finance: `src/tools/finance/` (prices, fundamentals, filings, stock screener)
    - Search: `src/tools/search/` (Exa, Perplexity, Tavily, LangSearch, X/Twitter)
    - Fetch: `src/tools/fetch/` (lightweight URL fetch via readability, no JS)
    - Browser: `src/tools/browser/` (Playwright-based web scraping)
    - Filesystem: `src/tools/filesystem/` (read, write, edit local files)
    - Memory: `src/tools/memory/` (memory search, get, update tools)
    - Heartbeat: `src/tools/heartbeat/` (periodic checklist tool)
    - Cron: `src/tools/cron/` (scheduled job management tool)
    - Skill: `src/tools/skill.ts` (skill invocation gateway)
  - Tool descriptions: `src/tools/descriptions/` (rich descriptions injected into system prompt)
  - Skills: `src/skills/` (SKILL.md-based extensible workflows)
  - Utils: `src/utils/` (env, config, caching, token estimation, markdown tables)
  - Evals: `src/evals/` (LangSmith evaluation runner with Ink UI)
- Config: `.dexter/settings.json` (persisted model/provider/search-provider selection)
- Environment: `.env` (API keys; see `env.example`)
- Scripts: `scripts/release.sh`

### `.dexter/` Runtime Directory

`.dexter/` is Dexter's own runtime directory. It is **not** `.claude/` (Claude Code's settings directory) — do not confuse them.

- `.dexter/settings.json` — persisted model, provider, and search-provider selection (gitignored)
- `.dexter/memory/` — persistent memory Markdown files (long-term and daily logs)
- `.dexter/memos/` — HTML investment memos produced by the `write-memo` skill
- `.dexter/RULES.md` — optional user-defined research rules; loaded into every system prompt
- `.dexter/SOUL.md` — optional identity override; takes precedence over repo-root `SOUL.md`
- `.dexter/cache/`, `.dexter/scratchpad/`, `.dexter/tool-results/`, `.dexter/messages/` — agent runtime scratch (all gitignored)

## Build, Test, and Development Commands

- Runtime: Bun (primary). Use `bun` for all commands.
- Install deps: `bun install`
- Run: `bun run start` or `bun run src/index.tsx`
- Dev (watch mode): `bun run dev`
- Type-check: `bun run typecheck`
- Tests: `bun test`
- Evals: `bun run src/evals/run.ts` (full) or `bun run src/evals/run.ts --sample 10` (sampled)
- Gateway: `bun run gateway` (start WhatsApp + Telegram gateway), `bun run gateway:login` (WhatsApp auth), `bun run gateway:login:telegram` (Telegram pairing)
- CI runs `bun run typecheck` and `bun test` on push/PR.

## Coding Style & Conventions

- Language: TypeScript (ESM, strict mode). JSX via React (Ink for CLI rendering).
- Prefer strict typing; avoid `any`.
- Keep files concise; extract helpers rather than duplicating code.
- Add brief comments for tricky or non-obvious logic.
- Do not add logging unless explicitly asked.
- Do not create README or documentation files unless explicitly asked.

## LLM Providers

- Default model: `gpt-5.5`. Provider detection is prefix-based (see `src/providers.ts`).
- Canonical provider registry: `src/providers.ts` — single source of truth for all provider metadata.
- Anthropic uses explicit `cache_control` on system prompt for prompt caching cost savings.
- Users switch providers/models via `/model` command in the CLI.

| Provider | Model prefix | API key env var | Fast model |
|---|---|---|---|
| OpenAI (default) | (none) | `OPENAI_API_KEY` | `gpt-5.4-mini` |
| Anthropic | `claude-` | `ANTHROPIC_API_KEY` | `claude-haiku-4-5` |
| Google | `gemini-` | `GOOGLE_API_KEY` | `gemini-3-flash-preview` |
| xAI | `grok-` | `XAI_API_KEY` | `grok-4-1-fast-reasoning` |
| Moonshot | `kimi-` | `MOONSHOT_API_KEY` | `kimi-k2-5` |
| DeepSeek | `deepseek-` | `DEEPSEEK_API_KEY` | `deepseek-v4-flash` |
| OpenRouter | `openrouter:` | `OPENROUTER_API_KEY` | `openrouter:openai/gpt-4o-mini` |
| Ollama (local) | `ollama:` | none | model-specific |

## Tools

Tool registry: `src/tools/registry.ts`. Tools are conditionally included based on env vars and discovered skills.

**Always registered:**
- `get_financials`: financial statements, metrics snapshots, multi-company queries
- `get_market_data`: stock/crypto prices, news, insider trades
- `read_filings`: SEC filing reader for 10-K, 10-Q, 8-K documents
- `stock_screener`: screen stocks by financial criteria (P/E, growth, margins, etc.)
- `web_fetch`: fetch a URL as markdown — lightweight, uses `@mozilla/readability`, no JS execution
- `browser`: Playwright-based full browser for JS-rendered pages and interactive navigation
- `read_file` / `write_file` / `edit_file`: local filesystem access
- `heartbeat`: view/update the periodic checklist at `.dexter/HEARTBEAT.md`
- `cron`: manage scheduled jobs (create, list, update, delete)
- `memory_search` / `memory_get` / `memory_update`: persistent memory access and management

**Conditional:**
- `web_search`: general web search; registered if any search key is set. Fallback chain: Exa → Perplexity → Tavily → LangSearch. User preferred provider (set via `/search`) is tried first.
- `x_search`: X/Twitter public search; registered if `X_BEARER_TOKEN` is set
- `skill`: invokes SKILL.md-defined workflows; registered if any skills are discovered. Each skill runs at most once per query.

## Skills

- Skills live as `SKILL.md` files with YAML frontmatter (`name`, `description`) and markdown body (workflow instructions).
- Built-in skills (all in `src/skills/`):
  - `dcf-valuation` (`src/skills/dcf/SKILL.md`) — DCF analysis; triggers on fair value / intrinsic value / price target questions
  - `write-memo` (`src/skills/write-memo/SKILL.md`) — buyside investment memo as self-contained HTML; outputs to `.dexter/memos/[TICKER]_[DIRECTION]_[DATE].html`
  - `x-research` (`src/skills/x-research/SKILL.md`) — X/Twitter public sentiment research (requires `X_BEARER_TOKEN`)
- Discovery: `src/skills/registry.ts` scans `src/skills/` subdirectories at startup.
- Skills are exposed to the LLM as metadata in the system prompt; the LLM invokes them via the `skill` tool.

## Agent Architecture

- Agent loop: `src/agent/agent.ts`. Iterative tool-calling loop with configurable max iterations (default 10).
- Scratchpad: `src/agent/scratchpad.ts`. Single source of truth for all tool results within a query.
- Context management: per-turn microcompact (`src/agent/microcompact.ts`) + threshold-based full compaction (`src/agent/compact.ts`); oldest results cleared when token threshold exceeded.
- Tool executor: `src/agent/tool-executor.ts`. Concurrent execution for `concurrencySafe` tools, sequential for others.
- Final answer: generated in a separate LLM call with full scratchpad context (no tools bound).
- Events: agent yields typed events (`tool_start`, `tool_end`, `thinking`, `answer_start`, `done`, etc.) for real-time UI updates.
- Memory: `MemoryManager` (`src/memory/`) handles semantic search over past conversations and stored facts; flushed at end of session.

## Gateway (WhatsApp + Telegram)

- Entry point: `src/gateway/index.ts`
- Run: `bun run gateway`. Authenticate WhatsApp: `bun run gateway:login`. Pair Telegram: `bun run gateway:login:telegram`.
- Channels implement the `ChannelPlugin` interface (`src/gateway/channels/types.ts`) and run under a generic `createChannelManager`:
  - WhatsApp via `@whiskeysockets/baileys` — `src/gateway/channels/whatsapp/`
  - Telegram via `grammy` (official Bot API) — `src/gateway/channels/telegram/`; DM-only. `TELEGRAM_BOT_TOKEN` in `.env`; `allowFrom` (user IDs) in `.dexter/gateway.json` under `channels.telegram`. Onboarding uses a one-time 8-digit pairing code (`/start <code>`). Inbound handler: `src/gateway/telegram-handler.ts`. Files sent to the bot download to `.dexter/uploads/` and the path is injected into the agent query.
- Features: inbound/outbound message handling, session management, group chat (WhatsApp mention-activation), access control, routing
- Uses the same agent core as the CLI; channel-agnostic routing (`resolveRoute`) and sessions (`runAgentForMessage`)

## Memory System

- Persistent memory stored as Markdown files in `.dexter/memory/` (long-term and daily logs)
- Semantic search: hybrid vector + full-text with temporal decay and MMR for diversity
- Embedding provider auto-detected from available API keys: OpenAI → Gemini → Ollama
- Tools: `memory_search` (semantic recall), `memory_get` (read by line range), `memory_update` (add/edit/delete)
- User-defined rules: `.dexter/RULES.md` — loaded into every system prompt; agent can update via `write_file`/`edit_file`

## Environment Variables

- LLM keys: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, `XAI_API_KEY`, `OPENROUTER_API_KEY`, `MOONSHOT_API_KEY`, `DEEPSEEK_API_KEY`
- Ollama: `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`)
- Finance: `FINANCIAL_DATASETS_API_KEY`
- Search: `EXASEARCH_API_KEY`, `PERPLEXITY_API_KEY`, `TAVILY_API_KEY`, `LANGSEARCH_API_KEY` (in fallback order)
- X/Twitter: `X_BEARER_TOKEN` (enables `x_search` tool and `x-research` skill)
- Telegram: `TELEGRAM_BOT_TOKEN` (enables the Telegram gateway channel)
- Tracing: `LANGSMITH_API_KEY`, `LANGSMITH_ENDPOINT`, `LANGSMITH_PROJECT`, `LANGSMITH_TRACING`
- Never commit `.env` files or real API keys.

## Agent Identity

- `SOUL.md` at the repo root defines Dexter's persona, investing philosophy, and values. It is loaded into every system prompt under the `## Identity` section.
- It is **not** a dev guidelines file — do not modify it for tooling reasons.
- User override: `.dexter/SOUL.md` takes precedence over the repo-root `SOUL.md` when present.
- Code reference: `loadSoulDocument()` in `src/agent/prompts.ts`

## Version & Release

- Version format: CalVer `YYYY.M.D` (no zero-padding). Tag prefix: `v`.
- Release script: `bash scripts/release.sh [version]` (defaults to today's date).
- Release flow: bump version in `package.json`, create git tag, push tag, create GitHub release via `gh`.
- Do not push or publish without user confirmation.

## Testing

- Framework: Bun's built-in test runner (primary), Jest config exists for legacy compatibility.
- Tests colocated as `*.test.ts`.
- Run `bun run typecheck` and `bun test` before pushing when you touch logic.

## Security

- API keys stored in `.env` (gitignored). Users can also enter keys interactively via the CLI.
- Config stored in `.dexter/settings.json`; entire `.dexter/` directory is gitignored.
- Never commit or expose real API keys, tokens, or credentials.
