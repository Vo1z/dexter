import { describe, expect, test } from 'bun:test';
import {
  isAllowedTelegramUser,
  splitTelegramMessage,
  TELEGRAM_MAX_MESSAGE_CHARS,
} from './outbound.js';

describe('isAllowedTelegramUser', () => {
  test('wildcard allows anyone', () => {
    expect(isAllowedTelegramUser(['*'], 123)).toBe(true);
    expect(isAllowedTelegramUser(['*'], '999')).toBe(true);
  });

  test('exact match by id', () => {
    expect(isAllowedTelegramUser(['123', '456'], 123)).toBe(true);
    expect(isAllowedTelegramUser(['123'], '123')).toBe(true);
  });

  test('miss returns false', () => {
    expect(isAllowedTelegramUser(['123'], 999)).toBe(false);
    expect(isAllowedTelegramUser([], 123)).toBe(false);
  });

  test('coerces number and string ids consistently', () => {
    expect(isAllowedTelegramUser(['42'], 42)).toBe(true);
    expect(isAllowedTelegramUser(['42'], '42')).toBe(true);
  });
});

describe('splitTelegramMessage', () => {
  test('short message stays as a single chunk', () => {
    expect(splitTelegramMessage('hello')).toEqual(['hello']);
  });

  test('empty message yields no chunks', () => {
    expect(splitTelegramMessage('')).toEqual([]);
  });

  test('splits on newlines and never exceeds the limit', () => {
    const line = 'x'.repeat(1000);
    const text = Array.from({ length: 10 }, () => line).join('\n');
    const chunks = splitTelegramMessage(text);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(TELEGRAM_MAX_MESSAGE_CHARS);
    }
    // Rejoining preserves content (newline boundaries are where we split).
    expect(chunks.join('\n')).toBe(text);
  });

  test('hard-splits a single line longer than the limit', () => {
    const text = 'a'.repeat(TELEGRAM_MAX_MESSAGE_CHARS + 500);
    const chunks = splitTelegramMessage(text);
    expect(chunks.length).toBe(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(TELEGRAM_MAX_MESSAGE_CHARS);
    }
    expect(chunks.join('')).toBe(text);
  });
});
