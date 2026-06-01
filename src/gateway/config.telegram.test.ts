import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  loadGatewayConfig,
  saveGatewayConfig,
  listTelegramAccountIds,
  resolveTelegramAccount,
} from './config.js';

const tmpDirs: string[] = [];
function tmpConfigPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dexter-gw-'));
  tmpDirs.push(dir);
  return join(dir, 'gateway.json');
}

afterEach(() => {
  while (tmpDirs.length) {
    rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('telegram config', () => {
  test('defaults to disabled with empty allowFrom when no file exists', () => {
    const cfg = loadGatewayConfig(tmpConfigPath());
    expect(cfg.channels.telegram.enabled).toBe(false);
    expect(cfg.channels.telegram.allowFrom).toEqual([]);
    expect(listTelegramAccountIds(cfg)).toEqual([]);
  });

  test('round-trips telegram settings through save/load', () => {
    const path = tmpConfigPath();
    const cfg = loadGatewayConfig(path);
    cfg.channels.telegram = { enabled: true, allowFrom: ['12345'] };
    saveGatewayConfig(cfg, path);

    const reloaded = loadGatewayConfig(path);
    expect(reloaded.channels.telegram.enabled).toBe(true);
    expect(reloaded.channels.telegram.allowFrom).toEqual(['12345']);
    expect(listTelegramAccountIds(reloaded)).toEqual([reloaded.gateway.accountId]);
  });

  test('resolveTelegramAccount dedupes/trims ids and defaults uploadDir', () => {
    const path = tmpConfigPath();
    const cfg = loadGatewayConfig(path);
    cfg.channels.telegram = { enabled: true, allowFrom: [' 7 ', '7', '8'] };
    const account = resolveTelegramAccount(cfg, 'default');
    expect(account.allowFrom).toEqual(['7', '8']);
    expect(account.uploadDir).toContain('uploads');
  });
});
