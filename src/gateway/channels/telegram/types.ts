/**
 * A normalized inbound Telegram message handed to the gateway handler.
 * Keeps the handler decoupled from grammy's context shape.
 */
export type TelegramInboundMessage = {
  accountId: string;
  chatId: number;
  senderId: number;
  senderName?: string;
  body: string;
  /** Local path to a downloaded attachment, if the message included a document. */
  filePath?: string;
  fileName?: string;
  reply: (text: string) => Promise<void>;
  sendTyping: () => Promise<void>;
};
