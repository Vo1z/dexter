import { describe, expect, test } from 'bun:test';
import { createTelegramPairingCode, validatePairing } from './login.js';

describe('createTelegramPairingCode', () => {
  test('produces an 8-digit numeric code', () => {
    for (let i = 0; i < 50; i++) {
      const code = createTelegramPairingCode();
      expect(code).toMatch(/^\d{8}$/);
    }
  });
});

describe('validatePairing', () => {
  const base = { expected: '12345678', createdAt: 1000, ttlMs: 60_000 };

  test('correct code within ttl is ok', () => {
    expect(
      validatePairing({ ...base, provided: '12345678', now: 5000 }),
    ).toBe('ok');
  });

  test('trims surrounding whitespace on provided code', () => {
    expect(
      validatePairing({ ...base, provided: '  12345678  ', now: 5000 }),
    ).toBe('ok');
  });

  test('wrong code is invalid', () => {
    expect(
      validatePairing({ ...base, provided: '00000000', now: 5000 }),
    ).toBe('invalid');
  });

  test('expired window returns expired even with correct code', () => {
    expect(
      validatePairing({ ...base, provided: '12345678', now: 1000 + 60_001 }),
    ).toBe('expired');
  });
});
