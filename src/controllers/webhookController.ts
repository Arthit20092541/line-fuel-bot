import type { Request, Response } from 'express';
import type { messagingApi, webhook } from '@line/bot-sdk';
import type { DatabaseRepository } from '../db/repositories';
import { buildMainMenuFlex } from '../flex-messages';
import type { LineContentService } from '../services/lineContentService';
import type { OcrService } from '../services/ocrService';
import type { ConversationStateMachine } from '../services/stateMachine';

export interface LineReplyClient {
  replyMessage(replyMessageRequest: messagingApi.ReplyMessageRequest): Promise<unknown>;
}

export interface WebhookLogger {
  info?: (message: string, meta?: unknown) => void;
  warn?: (message: string, meta?: unknown) => void;
  error?: (message: string, meta?: unknown) => void;
}

export interface WebhookHandlerDeps {
  repo: DatabaseRepository;
  stateMachine: ConversationStateMachine;
  lineClient: LineReplyClient;
  lineContentService: Pick<LineContentService, 'getImageContent'>;
  ocrService: Pick<OcrService, 'extractRefillFromImage'>;
  logger?: WebhookLogger;
}

const LINE_MAX_REPLY_MESSAGES = 5;
const DUMMY_REPLY_TOKENS = new Set([
  '00000000000000000000000000000000',
  'ffffffffffffffffffffffffffffffff',
]);

function extractUserId(source?: webhook.Source): string | undefined {
  if (!source) {
    return undefined;
  }
  if ('userId' in source && typeof source.userId === 'string' && source.userId.length > 0) {
    return source.userId;
  }
  return undefined;
}

function isDummyVerifyToken(replyToken?: string): boolean {
  return !replyToken || DUMMY_REPLY_TOKENS.has(replyToken);
}

function buildNoActiveTripImageReply(): messagingApi.TextMessage {
  return {
    type: 'text',
    text: 'กรุณาเริ่มทริปก่อนส่งรูปสลิปเติมน้ำมันนะครับ 🚗\nกด "เริ่มทริป" ด้านล่างเพื่อเริ่มต้นทริปใหม่ได้เลยครับ',
    quickReply: {
      items: [
        {
          type: 'action',
          action: {
            type: 'message',
            label: 'เริ่มทริป',
            text: 'เริ่มทริป',
          },
        },
        {
          type: 'action',
          action: {
            type: 'message',
            label: 'เมนูหลัก',
            text: 'เมนูหลัก',
          },
        },
      ],
    },
  };
}

function buildOcrErrorReply(): messagingApi.TextMessage {
  return {
    type: 'text',
    text: 'ขออภัย ไม่สามารถอ่านข้อมูลจากรูปสลิปได้ในขณะนี้ 🙏\nคุณสามารถลองส่งรูปที่ชัดขึ้นอีกครั้ง หรือกด "เติมน้ำมัน" เพื่อกรอกข้อมูลด้วยตัวเองได้เลยครับ',
    quickReply: {
      items: [
        {
          type: 'action',
          action: {
            type: 'message',
            label: 'เติมน้ำมัน',
            text: 'เติมน้ำมัน',
          },
        },
        {
          type: 'action',
          action: {
            type: 'message',
            label: 'เมนูหลัก',
            text: 'เมนูหลัก',
          },
        },
      ],
    },
  };
}

export function createWebhookHandler(
  deps: WebhookHandlerDeps
): (req: Request, res: Response) => Promise<void> {
  const { repo, stateMachine, lineClient, lineContentService, ocrService } = deps;
  const logger: Required<WebhookLogger> = {
    info: deps.logger?.info ?? ((msg, meta) => console.info(msg, meta ?? '')),
    warn: deps.logger?.warn ?? ((msg, meta) => console.warn(msg, meta ?? '')),
    error: deps.logger?.error ?? ((msg, meta) => console.error(msg, meta ?? '')),
  };

  async function safeReply(
    replyToken: string | undefined,
    messages: messagingApi.Message[]
  ): Promise<void> {
    if (isDummyVerifyToken(replyToken) || messages.length === 0) {
      return;
    }

    const payload = messages.slice(0, LINE_MAX_REPLY_MESSAGES);
    await lineClient.replyMessage({
      replyToken: replyToken!,
      messages: payload,
    });
  }

  async function handleFollowEvent(event: webhook.FollowEvent): Promise<void> {
    const userId = extractUserId(event.source);
    if (!userId) {
      return;
    }

    const user = repo.getOrCreateUser(userId);
    const vehicle = repo.getDefaultVehicle(user.id);
    const activeTrip = repo.getActiveTrip(user.id);
    const refills = activeTrip ? repo.getRefillsByTripId(activeTrip.id) : [];
    const totalRefillBaht = refills.reduce((sum, refill) => sum + refill.amountBaht, 0);
    const totalRefillLiters = refills.reduce((sum, refill) => sum + refill.liters, 0);

    const welcomeMessage: messagingApi.TextMessage = {
      type: 'text',
      text:
        'ยินดีต้อนรับสู่ Fuel Tracker Bot ⛽\n' +
        'ช่วยบันทึกการเติมน้ำมัน คำนวณอัตราสิ้นเปลือง (กม./ลิตร) และค่าน้ำมันเฉลี่ย (บาท/กม.) ' +
        'รองรับทั้งการพิมพ์เองและส่งรูปสลิป/หน้าจอ Max Me ให้ AI อ่านให้อัตโนมัติครับ',
    };

    const menuFlex = buildMainMenuFlex({
      userName: user.displayName ?? undefined,
      vehicle,
      activeTrip,
      refillCount: refills.length,
      totalRefillBaht,
      totalRefillLiters,
    });

    await safeReply(event.replyToken, [welcomeMessage, menuFlex]);
  }

  async function handleTextMessageEvent(
    event: webhook.MessageEvent,
    text: string
  ): Promise<void> {
    const userId = extractUserId(event.source);
    if (!userId) {
      return;
    }

    const messages = stateMachine.handleTextInput(userId, text);
    await safeReply(event.replyToken, messages);
  }

  async function handleImageMessageEvent(
    event: webhook.MessageEvent,
    messageId: string
  ): Promise<void> {
    const userId = extractUserId(event.source);
    if (!userId) {
      return;
    }

    const user = repo.getOrCreateUser(userId);
    const activeTrip = repo.getActiveTrip(user.id);

    if (!activeTrip) {
      await safeReply(event.replyToken, [buildNoActiveTripImageReply()]);
      return;
    }

    try {
      const { buffer, mimeType } = await lineContentService.getImageContent(messageId);
      const ocrResult = await ocrService.extractRefillFromImage(buffer, mimeType);
      const messages = stateMachine.handleOcrDraft(userId, ocrResult);
      await safeReply(event.replyToken, messages);
    } catch (error) {
      logger.error('[webhook] Failed to process image OCR', error);
      try {
        await safeReply(event.replyToken, [buildOcrErrorReply()]);
      } catch (replyError) {
        logger.error('[webhook] Failed to send OCR error reply', replyError);
      }
    }
  }

  async function handlePostbackEvent(event: webhook.PostbackEvent): Promise<void> {
    const userId = extractUserId(event.source);
    if (!userId) {
      return;
    }

    const data = event.postback?.data ?? '';
    const messages = stateMachine.handlePostback(userId, data);
    await safeReply(event.replyToken, messages);
  }

  async function processEvent(event: webhook.Event): Promise<void> {
    switch (event.type) {
      case 'follow':
        await handleFollowEvent(event);
        break;
      case 'message':
        if (event.message.type === 'text') {
          await handleTextMessageEvent(event, event.message.text);
        } else if (event.message.type === 'image') {
          await handleImageMessageEvent(event, event.message.id);
        }
        break;
      case 'postback':
        await handlePostbackEvent(event);
        break;
      default:
        logger.info(`[webhook] Ignoring unsupported event type: ${event.type}`);
        break;
    }
  }

  return async (req: Request, res: Response): Promise<void> => {
    try {
      const body = req.body as Partial<webhook.CallbackRequest> | undefined;
      const events = Array.isArray(body?.events) ? body.events : [];

      for (const event of events) {
        try {
          await processEvent(event);
        } catch (eventError) {
          logger.error('[webhook] Error processing LINE event', eventError);
        }
      }
    } catch (unexpectedError) {
      logger.error('[webhook] Unexpected error in webhook handler', unexpectedError);
    }

    if (!res.headersSent) {
      res.status(200).json({ status: 'ok' });
    }
  };
}
