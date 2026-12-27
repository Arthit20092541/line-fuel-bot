import crypto from 'node:crypto';
import type { messagingApi } from '@line/bot-sdk';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import {
  createWebhookHandler,
  type LineReplyClient,
  type WebhookLogger,
} from '../src/controllers/webhookController';
import { initDatabase } from '../src/db/database';
import { DatabaseRepository } from '../src/db/repositories';
import { createApp } from '../src/index';
import { ConversationStateMachine } from '../src/services/stateMachine';
import type { OcrRefillResult } from '../src/types';

function makeEventBase(userId: string) {
  return {
    timestamp: Date.now(),
    mode: 'active' as const,
    source: {
      type: 'user' as const,
      userId,
    },
    webhookEventId: `evt-${Math.random().toString(36).slice(2, 10)}`,
    deliveryContext: {
      isRedelivery: false,
    },
  };
}

describe('webhookController integration tests', () => {
  let db: Database.Database;
  let repo: DatabaseRepository;
  let stateMachine: ConversationStateMachine;
  let replyMessageMock: ReturnType<typeof vi.fn>;
  let lineClient: LineReplyClient;
  let getImageContentMock: ReturnType<typeof vi.fn>;
  let extractRefillFromImageMock: ReturnType<typeof vi.fn>;
  let logger: Required<WebhookLogger>;
  let app: express.Express;

  beforeEach(() => {
    db = initDatabase(':memory:');
    repo = new DatabaseRepository(db);
    stateMachine = new ConversationStateMachine(repo);

    replyMessageMock = vi.fn().mockResolvedValue({ sentMessages: [] });
    lineClient = {
      replyMessage: replyMessageMock,
    };

    getImageContentMock = vi.fn().mockResolvedValue({
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
      mimeType: 'image/jpeg',
    });

    const sampleOcrResult: OcrRefillResult = {
      branch: 'PT ปทุมธานี',
      amountBaht: 650,
      pricePerLiter: 30.07,
      liters: 21.6162,
      points: 21,
      confidence: 'HIGH',
    };
    extractRefillFromImageMock = vi.fn().mockResolvedValue(sampleOcrResult);

    logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const webhookHandler = createWebhookHandler({
      repo,
      stateMachine,
      lineClient,
      lineContentService: {
        getImageContent: getImageContentMock,
      },
      ocrService: {
        extractRefillFromImage: extractRefillFromImageMock,
      },
      logger,
    });

    app = createApp({
      repo,
      channelSecret: '',
      handleWebhook: webhookHandler,
    });
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  it('serves GET /health with HTTP 200', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('line-fuel-tracker');
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('handles follow event by registering the user and sending welcome + Main Menu Flex', async () => {
    const res = await request(app)
      .post('/webhook')
      .send({
        destination: 'Ubot123456',
        events: [
          {
            ...makeEventBase('U-follow-user'),
            type: 'follow',
            replyToken: 'reply-token-follow',
            follow: { isUnblocked: false },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });

    const savedUser = repo.getUserByLineId('U-follow-user');
    expect(savedUser).not.toBeNull();
    expect(savedUser?.state).toBe('IDLE');

    expect(replyMessageMock).toHaveBeenCalledTimes(1);
    const callArg = replyMessageMock.mock.calls[0][0] as messagingApi.ReplyMessageRequest;
    expect(callArg.replyToken).toBe('reply-token-follow');
    expect(callArg.messages).toHaveLength(2);
    expect(callArg.messages[0].type).toBe('text');
    expect(callArg.messages[1].type).toBe('flex');
  });

  it('handles text message flow by delegating to ConversationStateMachine', async () => {
    const res = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase('U-text-user'),
            type: 'message',
            replyToken: 'reply-token-menu',
            message: {
              id: 'msg-1',
              type: 'text',
              text: 'เมนู',
            },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(replyMessageMock).toHaveBeenCalledTimes(1);

    const callArg = replyMessageMock.mock.calls[0][0] as messagingApi.ReplyMessageRequest;
    expect(callArg.replyToken).toBe('reply-token-menu');
    expect(callArg.messages.length).toBeGreaterThan(0);
    expect(callArg.messages.some((m) => m.type === 'flex')).toBe(true);
  });

  it('handles image sent without an active trip by replying politely with Quick Replies', async () => {
    const res = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase('U-no-trip'),
            type: 'message',
            replyToken: 'reply-token-no-trip',
            message: {
              id: 'img-no-trip',
              type: 'image',
              contentProvider: { type: 'line' },
            },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(getImageContentMock).not.toHaveBeenCalled();
    expect(extractRefillFromImageMock).not.toHaveBeenCalled();

    expect(replyMessageMock).toHaveBeenCalledTimes(1);
    const callArg = replyMessageMock.mock.calls[0][0] as messagingApi.ReplyMessageRequest;
    expect(callArg.messages).toHaveLength(1);
    const reply = callArg.messages[0] as messagingApi.TextMessage;
    expect(reply.type).toBe('text');
    expect(reply.text).toContain('เริ่มทริป');

    const quickReplyLabels = reply.quickReply?.items.map((item) => {
      const action = item.action as { label?: string };
      return action.label;
    });
    expect(quickReplyLabels).toEqual(['เริ่มทริป', 'เมนูหลัก']);
  });

  it('handles full image OCR -> confirm -> save refill flow end-to-end', async () => {
    const lineUserId = 'U-ocr-flow';
    const user = repo.getOrCreateUser(lineUserId, 'Tester');
    const vehicle = repo.upsertDefaultVehicle(user.id, {
      name: 'Honda City',
      tankCapacityLiters: 40,
      gaugeBars: 10,
    });
    const trip = repo.createTrip(user.id, vehicle.id, {
      name: 'ทริปเชียงใหม่',
      startOdometer: 143240,
      startFuelLiters: 40,
    });

    // Step 1: User sends fuel slip image
    const imageRes = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase(lineUserId),
            type: 'message',
            replyToken: 'reply-token-ocr-1',
            message: {
              id: 'img-slip-1',
              type: 'image',
              contentProvider: { type: 'line' },
            },
          },
        ],
      });

    expect(imageRes.status).toBe(200);
    expect(getImageContentMock).toHaveBeenCalledWith('img-slip-1');
    expect(extractRefillFromImageMock).toHaveBeenCalledTimes(1);

    const userAfterImage = repo.getUserByLineId(lineUserId);
    expect(userAfterImage?.state).toBe('REFILL_CONFIRM_OCR');
    expect(userAfterImage?.stateData).not.toBeNull();

    expect(replyMessageMock).toHaveBeenCalledTimes(1);
    const ocrReplyCall = replyMessageMock.mock.calls[0][0] as messagingApi.ReplyMessageRequest;
    const confirmMsg = ocrReplyCall.messages[ocrReplyCall.messages.length - 1];
    const confirmQuickReplyLabels = confirmMsg.quickReply?.items.map((item) => {
      const action = item.action as { label?: string };
      return action.label;
    });
    expect(confirmQuickReplyLabels).toEqual(['ยืนยันบันทึก', 'แก้ไขตัวเลข', 'ยกเลิก']);

    // Step 2: User taps "ยืนยันบันทึก"
    const confirmRes = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase(lineUserId),
            type: 'message',
            replyToken: 'reply-token-ocr-confirm',
            message: {
              id: 'msg-confirm-1',
              type: 'text',
              text: 'ยืนยันบันทึก',
            },
          },
        ],
      });

    expect(confirmRes.status).toBe(200);
    expect(replyMessageMock).toHaveBeenCalledTimes(2);

    const userAfterConfirm = repo.getUserByLineId(lineUserId);
    expect(userAfterConfirm?.state).toBe('IDLE');

    const refills = repo.getRefillsByTripId(trip.id);
    expect(refills).toHaveLength(1);
    expect(refills[0].branch).toBe('PT ปทุมธานี');
    expect(refills[0].amountBaht).toBe(650);
    expect(refills[0].pricePerLiter).toBe(30.07);
    expect(refills[0].points).toBe(21);
    expect(refills[0].source).toBe('OCR');

    const savedReplyCall = replyMessageMock.mock.calls[1][0] as messagingApi.ReplyMessageRequest;
    expect(savedReplyCall.messages.some((m) => m.type === 'flex')).toBe(true);
  });

  it('catches OCR/network errors gracefully and replies with Thai manual-entry fallback', async () => {
    const lineUserId = 'U-ocr-error';
    const user = repo.getOrCreateUser(lineUserId);
    const vehicle = repo.upsertDefaultVehicle(user.id, {
      name: 'Toyota Yaris',
      tankCapacityLiters: 42,
      gaugeBars: 10,
    });
    repo.createTrip(user.id, vehicle.id, {
      name: 'ทริปหัวหิน',
      startOdometer: 50000,
      startFuelLiters: 42,
    });

    extractRefillFromImageMock.mockRejectedValueOnce(new Error('Gemini API timeout'));

    const res = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase(lineUserId),
            type: 'message',
            replyToken: 'reply-token-ocr-err',
            message: {
              id: 'img-fail-1',
              type: 'image',
              contentProvider: { type: 'line' },
            },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(logger.error).toHaveBeenCalled();

    expect(replyMessageMock).toHaveBeenCalledTimes(1);
    const callArg = replyMessageMock.mock.calls[0][0] as messagingApi.ReplyMessageRequest;
    const reply = callArg.messages[0] as messagingApi.TextMessage;
    expect(reply.type).toBe('text');
    expect(reply.text).toContain('เติมน้ำมัน');
    const labels = reply.quickReply?.items.map((item) => (item.action as { label?: string }).label);
    expect(labels).toEqual(['เติมน้ำมัน', 'เมนูหลัก']);
  });

  it('handles postback events by delegating to ConversationStateMachine', async () => {
    const postbackSpy = vi.spyOn(stateMachine, 'handlePostback');

    const res = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase('U-postback-user'),
            type: 'postback',
            replyToken: 'reply-token-postback',
            postback: {
              data: 'action=menu',
            },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(postbackSpy).toHaveBeenCalledWith('U-postback-user', 'action=menu');
    expect(replyMessageMock).toHaveBeenCalledTimes(1);
  });

  it('returns HTTP 200 even when lineClient.replyMessage throws and continues processing remaining events', async () => {
    replyMessageMock
      .mockRejectedValueOnce(new Error('LINE API temporary failure'))
      .mockResolvedValueOnce({ sentMessages: [] });

    const res = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase('U-err-1'),
            type: 'message',
            replyToken: 'reply-token-fail',
            message: { id: 'm1', type: 'text', text: 'เมนู' },
          },
          {
            ...makeEventBase('U-ok-2'),
            type: 'message',
            replyToken: 'reply-token-ok',
            message: { id: 'm2', type: 'text', text: 'เมนู' },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(logger.error).toHaveBeenCalled();
    expect(replyMessageMock).toHaveBeenCalledTimes(2);
  });

  it('skips LINE replyMessage call for LINE Console dummy verify reply tokens', async () => {
    const res = await request(app)
      .post('/webhook')
      .send({
        events: [
          {
            ...makeEventBase('U-verify'),
            type: 'message',
            replyToken: '00000000000000000000000000000000',
            message: { id: 'm-verify', type: 'text', text: 'เมนู' },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(replyMessageMock).not.toHaveBeenCalled();
  });

  it('verifies LINE HMAC-SHA256 signature via createApp middleware (accepts valid, rejects invalid with 401)', async () => {
    const testSecret = 'test-channel-secret-12345';
    const signedHandler = createWebhookHandler({
      repo,
      stateMachine,
      lineClient,
      lineContentService: { getImageContent: getImageContentMock },
      ocrService: { extractRefillFromImage: extractRefillFromImageMock },
      logger,
    });

    const signedApp = createApp({
      repo,
      channelSecret: testSecret,
      handleWebhook: signedHandler,
    });

    const payload = JSON.stringify({
      events: [
        {
          ...makeEventBase('U-signed-user'),
          type: 'message',
          replyToken: 'reply-token-signed',
          message: { id: 'm-signed', type: 'text', text: 'เมนู' },
        },
      ],
    });

    const validSignature = crypto
      .createHmac('sha256', testSecret)
      .update(payload)
      .digest('base64');

    // Invalid signature -> 401
    const invalidRes = await request(signedApp)
      .post('/webhook')
      .set('Content-Type', 'application/json')
      .set('x-line-signature', 'invalid-signature')
      .send(payload);

    expect(invalidRes.status).toBe(401);
    expect(replyMessageMock).not.toHaveBeenCalled();

    // Valid signature -> 200 and processed
    const validRes = await request(signedApp)
      .post('/webhook')
      .set('Content-Type', 'application/json')
      .set('x-line-signature', validSignature)
      .send(payload);

    expect(validRes.status).toBe(200);
    expect(validRes.body).toEqual({ status: 'ok' });
    expect(replyMessageMock).toHaveBeenCalledTimes(1);
    const callArg = replyMessageMock.mock.calls[0][0] as messagingApi.ReplyMessageRequest;
    expect(callArg.replyToken).toBe('reply-token-signed');
    expect(callArg.messages.some((m) => m.type === 'flex')).toBe(true);
  });
});

