import { Bot, type Context } from 'grammy';
import { downloadTelegramFile } from './download.js';
import { isAllowedTelegramUser, splitTelegramMessage } from './outbound.js';
import type { TelegramInboundMessage } from './types.js';

export { isAllowedTelegramUser } from './outbound.js';

function buildUnauthorizedReply(userId: number): string {
  return [
    "Hi! I'm Dexter, a financial research assistant.",
    '',
    "You're not on this bot's access list. Your Telegram user ID is:",
    '',
    String(userId),
    '',
    'Share it with whoever runs this bot, or run `bun run gateway:login:telegram` to authorize.',
  ].join('\n');
}

/**
 * Build a grammy Bot wired for DM-only operation:
 *  - ignores non-private chats
 *  - enforces the allowlist (replying with the user's ID when unknown)
 *  - downloads document attachments into uploadDir
 *  - normalizes each message into a TelegramInboundMessage for the handler
 */
export function createTelegramBot(params: {
  token: string;
  accountId: string;
  allowFrom: string[];
  uploadDir: string;
  onMessage: (msg: TelegramInboundMessage) => Promise<void>;
}): Bot {
  const bot = new Bot(params.token);

  bot.on('message', async (ctx: Context) => {
    // DM-only: ignore groups, supergroups, and channels.
    if (ctx.chat?.type !== 'private') {
      return;
    }

    const from = ctx.from;
    if (!from) {
      return;
    }

    // Access control: never go silent — tell unknown users their ID.
    if (!isAllowedTelegramUser(params.allowFrom, from.id)) {
      await ctx.reply(buildUnauthorizedReply(from.id));
      return;
    }

    let body = ctx.message?.text ?? ctx.message?.caption ?? '';
    let filePath: string | undefined;
    let fileName: string | undefined;

    const document = ctx.message?.document;
    if (document) {
      try {
        const downloaded = await downloadTelegramFile({
          fileId: document.file_id,
          fileName: document.file_name,
          token: params.token,
          uploadDir: params.uploadDir,
        });
        filePath = downloaded.path;
        fileName = downloaded.name;
      } catch (err) {
        await ctx.reply(`Sorry, I couldn't download that file: ${(err as Error).message}`);
        return;
      }
    }

    if (!body.trim() && !filePath) {
      return;
    }

    const inbound: TelegramInboundMessage = {
      accountId: params.accountId,
      chatId: ctx.chat.id,
      senderId: from.id,
      senderName: from.first_name,
      body,
      filePath,
      fileName,
      reply: async (text: string) => {
        for (const chunk of splitTelegramMessage(text)) {
          await ctx.reply(chunk, { parse_mode: 'HTML' });
        }
      },
      sendTyping: async () => {
        await ctx.replyWithChatAction('typing');
      },
    };

    await params.onMessage(inbound);
  });

  return bot;
}
