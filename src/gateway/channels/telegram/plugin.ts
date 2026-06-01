import type { GatewayConfig, TelegramAccountConfig } from '../../config.js';
import { listTelegramAccountIds, resolveTelegramAccount } from '../../config.js';
import type { ChannelPlugin } from '../types.js';
import { createTelegramBot } from './inbound.js';
import { registerBot } from './outbound.js';
import type { TelegramInboundMessage } from './types.js';

export function createTelegramPlugin(params: {
  loadConfig: () => GatewayConfig;
  onMessage: (msg: TelegramInboundMessage) => Promise<void>;
}): ChannelPlugin<GatewayConfig, TelegramAccountConfig> {
  return {
    id: 'telegram',
    config: {
      listAccountIds: (cfg) => listTelegramAccountIds(cfg),
      resolveAccount: (cfg, accountId) => resolveTelegramAccount(cfg, accountId),
      isEnabled: (account) => account.enabled,
      isConfigured: () => Boolean(process.env.TELEGRAM_BOT_TOKEN),
    },
    gateway: {
      startAccount: async (ctx) => {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (!token) {
          throw new Error('TELEGRAM_BOT_TOKEN is not set.');
        }

        const bot = createTelegramBot({
          token,
          accountId: ctx.accountId,
          allowFrom: ctx.account.allowFrom,
          uploadDir: ctx.account.uploadDir,
          onMessage: params.onMessage,
        });
        registerBot(ctx.accountId, bot);

        // Stop the bot when the channel manager aborts this account.
        const onAbort = () => void bot.stop();
        ctx.abortSignal.addEventListener('abort', onAbort, { once: true });

        try {
          // bot.start() runs long-polling and resolves once bot.stop() is called.
          await bot.start({
            onStart: () => {
              ctx.setStatus({ connected: true, lastError: null });
            },
          });
        } finally {
          ctx.abortSignal.removeEventListener('abort', onAbort);
          registerBot(ctx.accountId, null);
          ctx.setStatus({ connected: false });
        }
      },
      stopAccount: async (ctx) => {
        // startAccount's abort handler stops the bot; nothing extra needed here.
        ctx.setStatus({ connected: false });
      },
    },
    status: {
      defaultRuntime: {
        accountId: 'default',
        running: false,
        connected: false,
        lastError: null,
      },
    },
  };
}
