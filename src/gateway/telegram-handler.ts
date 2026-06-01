import type { GatewayConfig } from './config.js';
import type { TelegramInboundMessage } from './channels/telegram/types.js';
import { resolveRoute } from './routing/resolve-route.js';
import { resolveSessionStorePath, upsertSessionMeta } from './sessions/store.js';
import { runAgentForMessage, isSessionRunning, enqueueForSession } from './agent-runner.js';
import { getSetting } from '../utils/config.js';

const TYPING_INTERVAL_MS = 5000;

function elide(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 3) + '...';
}

/**
 * Build the agent query, injecting the downloaded file path when present so the
 * agent can read_file and act on it per the user's instruction. Use-case-agnostic:
 * what happens to the file is driven by the user's message and the agent's tools.
 */
function buildQuery(inbound: TelegramInboundMessage): string {
  if (inbound.filePath) {
    const label = inbound.fileName ?? inbound.filePath;
    const instruction = inbound.body.trim();
    const fileNote = `User sent a file saved at ${inbound.filePath} (${label}).`;
    return instruction ? `${fileNote} ${instruction}` : fileNote;
  }
  return inbound.body;
}

/**
 * Handle one inbound Telegram DM. Mirrors the WhatsApp gateway flow but DM-only:
 * route → session → typing loop → agent → reply (chunked by inbound.reply).
 */
export async function handleTelegramInbound(
  cfg: GatewayConfig,
  inbound: TelegramInboundMessage,
): Promise<void> {
  const bodyPreview = elide(inbound.body.replace(/\n/g, ' '), 50);
  console.log(
    `Inbound telegram message from ${inbound.senderId} (${inbound.body.length} chars` +
      `${inbound.filePath ? ', +file' : ''}): "${bodyPreview}"`,
  );

  const route = resolveRoute({
    cfg,
    channel: 'telegram',
    accountId: inbound.accountId,
    peer: { kind: 'direct', id: String(inbound.senderId) },
  });

  const storePath = resolveSessionStorePath(route.agentId);
  upsertSessionMeta({
    storePath,
    sessionKey: route.sessionKey,
    channel: 'telegram',
    to: String(inbound.chatId),
    accountId: route.accountId,
    agentId: route.agentId,
  });

  const query = buildQuery(inbound);
  const model = getSetting('modelId', 'gpt-5.5') as string;
  const modelProvider = getSetting('provider', 'openai') as string;

  // If the agent is already running for this session, enqueue for mid-run injection.
  if (isSessionRunning(route.sessionKey)) {
    enqueueForSession(route.sessionKey, model, query);
    return;
  }

  // Keep the typing indicator alive during long agent runs.
  let typingTimer: ReturnType<typeof setInterval> | undefined;
  const startTypingLoop = async () => {
    await inbound.sendTyping();
    typingTimer = setInterval(() => {
      void inbound.sendTyping();
    }, TYPING_INTERVAL_MS);
  };
  const stopTypingLoop = () => {
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = undefined;
    }
  };

  try {
    await startTypingLoop();

    const startedAt = Date.now();
    const answer = await runAgentForMessage({
      sessionKey: route.sessionKey,
      query,
      model,
      modelProvider,
      channel: 'telegram',
    });
    const durationMs = Date.now() - startedAt;

    stopTypingLoop();

    if (answer.trim()) {
      await inbound.reply(answer.trim());
      console.log(`Sent telegram reply (${answer.length} chars, ${durationMs}ms)`);
    } else {
      console.log(`Agent returned empty response (${durationMs}ms)`);
    }
  } catch (err) {
    stopTypingLoop();
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`Error handling telegram message: ${msg}`);
  }
}
