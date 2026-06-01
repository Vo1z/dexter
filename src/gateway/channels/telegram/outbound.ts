import type { Bot } from 'grammy';

/** Telegram hard-caps a single message at 4096 characters. */
export const TELEGRAM_MAX_MESSAGE_CHARS = 4096;

const bots = new Map<string, Bot>();

export function registerBot(accountId: string, bot: Bot | null): void {
  if (!bot) {
    bots.delete(accountId);
    return;
  }
  bots.set(accountId, bot);
}

function getBot(accountId: string): Bot {
  const bot = bots.get(accountId);
  if (!bot) {
    throw new Error(`No active Telegram bot for account ${accountId}. Run the gateway first.`);
  }
  return bot;
}

/**
 * Split a message into chunks that respect Telegram's 4096-char limit.
 * Prefers to break on paragraph/line boundaries; falls back to a hard slice
 * for single lines that exceed the limit.
 */
export function splitTelegramMessage(
  text: string,
  maxChars: number = TELEGRAM_MAX_MESSAGE_CHARS,
): string[] {
  if (text.length <= maxChars) {
    return text.length > 0 ? [text] : [];
  }

  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    if (current.length > 0) {
      chunks.push(current);
      current = '';
    }
  };

  for (const line of text.split('\n')) {
    // A single line longer than the limit must be hard-split.
    if (line.length > maxChars) {
      pushCurrent();
      for (let i = 0; i < line.length; i += maxChars) {
        chunks.push(line.slice(i, i + maxChars));
      }
      continue;
    }

    const candidate = current.length === 0 ? line : `${current}\n${line}`;
    if (candidate.length > maxChars) {
      pushCurrent();
      current = line;
    } else {
      current = candidate;
    }
  }

  pushCurrent();
  return chunks;
}

/**
 * Send a (possibly long) message to a Telegram chat as plain text.
 * Re-checks the allowlist at send time as defense-in-depth.
 */
export async function sendMessageTelegram(params: {
  chatId: number;
  body: string;
  accountId: string;
  allowFrom: string[];
}): Promise<void> {
  if (!isAllowedTelegramUser(params.allowFrom, params.chatId)) {
    throw new Error(`Outbound blocked: ${params.chatId} is not in allowFrom.`);
  }
  const bot = getBot(params.accountId);
  for (const chunk of splitTelegramMessage(params.body)) {
    await bot.api.sendMessage(params.chatId, chunk, { parse_mode: 'HTML' });
  }
}

/**
 * Allowlist check for Telegram user IDs. Accepts '*' as a wildcard.
 * IDs are compared as strings since config stores them as strings.
 */
export function isAllowedTelegramUser(
  allowFrom: string[],
  userId: number | string,
): boolean {
  if (allowFrom.includes('*')) {
    return true;
  }
  return allowFrom.includes(String(userId));
}
