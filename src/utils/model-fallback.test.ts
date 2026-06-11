import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findAvailableProvider, resolveUsableModel } from './model-fallback.js';

// All provider key env vars we toggle to get a deterministic environment.
const KEY_VARS = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GOOGLE_API_KEY',
  'XAI_API_KEY',
  'MOONSHOT_API_KEY',
  'DEEPSEEK_API_KEY',
  'OPENROUTER_API_KEY',
];

let originalCwd: string;
let tmpDir: string;
const savedKeys: Record<string, string | undefined> = {};

function writeSettings(config: Record<string, unknown>): void {
  mkdirSync(join(tmpDir, '.dexter'), { recursive: true });
  writeFileSync(join(tmpDir, '.dexter', 'settings.json'), JSON.stringify(config, null, 2));
}

beforeEach(() => {
  // Isolate cwd so `.env` and `.dexter/settings.json` reads hit an empty temp dir.
  originalCwd = process.cwd();
  tmpDir = mkdtempSync(join(tmpdir(), 'model-fallback-'));
  process.chdir(tmpDir);

  // Clear any provider keys dotenv loaded from the real .env at import time.
  for (const v of KEY_VARS) {
    savedKeys[v] = process.env[v];
    delete process.env[v];
  }
});

afterEach(() => {
  process.chdir(originalCwd);
  rmSync(tmpDir, { recursive: true, force: true });
  for (const v of KEY_VARS) {
    if (savedKeys[v] === undefined) delete process.env[v];
    else process.env[v] = savedKeys[v];
  }
});

describe('findAvailableProvider', () => {
  test('returns null when no provider keys are present', () => {
    expect(findAvailableProvider()).toBeNull();
  });

  test('respects registry order (openai before anthropic)', () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(findAvailableProvider()?.providerId).toBe('openai');
  });

  test('skips providers without a present key', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(findAvailableProvider()).toEqual({ providerId: 'anthropic', modelId: 'claude-sonnet-4-6' });
  });

  test('honors the exclude set', () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(findAvailableProvider(new Set(['openai']))?.providerId).toBe('anthropic');
  });

  test('skips openrouter (no default model) even when its key is set', () => {
    process.env.OPENROUTER_API_KEY = 'sk-test';
    expect(findAvailableProvider()).toBeNull();
  });
});

describe('resolveUsableModel', () => {
  test('switches away from configured provider with no key', () => {
    writeSettings({ provider: 'openai', modelId: 'gpt-5.5' });
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(resolveUsableModel()).toEqual({
      provider: 'anthropic',
      modelId: 'claude-sonnet-4-6',
      changed: true,
      noKeyAvailable: false,
    });
  });

  test('keeps configured model when its routed provider key is present', () => {
    writeSettings({ provider: 'anthropic', modelId: 'claude-opus-4-8' });
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    const r = resolveUsableModel();
    expect(r.provider).toBe('anthropic');
    expect(r.modelId).toBe('claude-opus-4-8');
    expect(r.changed).toBe(false);
  });

  test('reports noKeyAvailable when nothing is usable', () => {
    writeSettings({ provider: 'openai', modelId: 'gpt-5.5' });
    const r = resolveUsableModel();
    expect(r.noKeyAvailable).toBe(true);
    expect(r.changed).toBe(false);
  });

  test('preserves explicit ollama selection without switching', () => {
    writeSettings({ provider: 'ollama', modelId: 'ollama:llama3.1' });
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(resolveUsableModel()).toEqual({
      provider: 'ollama',
      modelId: 'ollama:llama3.1',
      changed: false,
      noKeyAvailable: false,
    });
  });
});
