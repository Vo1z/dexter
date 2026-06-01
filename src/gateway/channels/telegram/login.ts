import { randomInt } from 'node:crypto';
import { Bot } from 'grammy';

const PAIRING_TTL_MS = 5 * 60 * 1000;

/** Generate a random 8-digit pairing code shown in the terminal only. */
export function createTelegramPairingCode(): string {
  return String(randomInt(10_000_000, 100_000_000));
}

export type PairingValidation = 'ok' | 'invalid' | 'expired';

/** Pure validation helper (unit-tested): checks code match and TTL. */
export function validatePairing(params: {
  expected: string;
  provided: string;
  createdAt: number;
  now: number;
  ttlMs?: number;
}): PairingValidation {
  const ttl = params.ttlMs ?? PAIRING_TTL_MS;
  if (params.now > params.createdAt + ttl) {
    return 'expired';
  }
  return params.provided.trim() === params.expected ? 'ok' : 'invalid';
}

/**
 * Run a one-time pairing flow: print a code, wait for the user to send
 * `/auth <code>` to the bot, then capture and persist their user ID.
 *
 * Resolves once pairing succeeds (the temporary bot is stopped).
 */
export async function loginTelegram(params: {
  token: string;
  onPaired: (userId: number, userName?: string) => void | Promise<void>;
}): Promise<void> {
  const code = createTelegramPairingCode();
  const createdAt = Date.now();

  console.log('');
  console.log('Send this message to your bot on Telegram to complete setup:');
  console.log('');
  console.log(`  /auth ${code}`);
  console.log('');
  console.log('(Code expires in 5 minutes.)');
  console.log('Waiting for pairing...');

  const bot = new Bot(params.token);
  let paired = false;

  bot.command('auth', async (ctx) => {
    const provided = (ctx.match ?? '').toString();
    const result = validatePairing({
      expected: code,
      provided,
      createdAt,
      now: Date.now(),
    });

    if (result === 'expired') {
      await ctx.reply('Pairing code expired. Re-run `bun run gateway:login:telegram`.');
      return;
    }
    if (result === 'invalid') {
      await ctx.reply('Invalid pairing code.');
      return;
    }

    const userId = ctx.from!.id;
    const userName = ctx.from?.first_name;
    await ctx.reply(`Paired! You (ID: ${userId}) can now use this bot.`);
    await params.onPaired(userId, userName);
    paired = true;
    console.log(`Paired with ${userName ?? 'user'} (ID: ${userId}).`);
    // Stop after the handler returns so the confirmation reply is delivered.
    void bot.stop();
  });

  // Silently ignore anything that isn't /auth during the pairing window.
  bot.on('message', () => {});

  // Expire the pairing window even if no one pairs.
  const timer = setTimeout(() => {
    if (!paired) {
      console.log('Pairing window expired. No user was paired.');
      void bot.stop();
    }
  }, PAIRING_TTL_MS);
  timer.unref?.();

  await bot.start();
  clearTimeout(timer);
}
