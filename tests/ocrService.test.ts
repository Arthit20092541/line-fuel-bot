import { describe, expect, it, vi } from 'vitest';
import {
  LineContentService,
  detectImageMimeType,
  type FetchFn,
  type FetchResponseLike,
} from '../src/services/lineContentService';
import {
  DEFAULT_GEMINI_MODEL,
  OCR_EXTRACTION_PROMPT,
  OcrService,
  buildOcrConfirmationQuickReply,
  parseOcrJsonResponse,
  type OcrGenerateFn,
} from '../src/services/ocrService';

function createMockResponse(options: {
  ok: boolean;
  status: number;
  statusText?: string;
  contentType?: string | null;
  body?: Uint8Array;
}): FetchResponseLike {
  const bytes = options.body ?? new Uint8Array();
  const arrayBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBuffer).set(bytes);

  return {
    ok: options.ok,
    status: options.status,
    statusText: options.statusText ?? (options.ok ? 'OK' : 'Error'),
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type'
          ? (options.contentType ?? null)
          : null,
    },
    arrayBuffer: async () => arrayBuffer,
  };
}

describe('parseOcrJsonResponse', () => {
  it('parses a Thai fuel slip JSON response (PTT/PT station)', () => {
    const rawJson = JSON.stringify({
      branch: 'PTT สาขาบางนา กม.12',
      amountBaht: 900,
      pricePerLiter: 30.07,
      liters: 29.9302,
      points: null,
      confidence: 'HIGH',
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result).toEqual({
      branch: 'PTT สาขาบางนา กม.12',
      amountBaht: 900,
      pricePerLiter: 30.07,
      liters: 29.9302,
      points: null,
      rawText: rawJson,
      confidence: 'HIGH',
    });
  });

  it('parses a Max Me app screenshot JSON response with branch and loyalty points', () => {
    const rawJson = JSON.stringify({
      branch: 'PT ปทุมธานี',
      amountBaht: 650,
      pricePerLiter: 30.07,
      liters: 21.6162,
      points: 21,
      confidence: 'HIGH',
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result).toEqual({
      branch: 'PT ปทุมธานี',
      amountBaht: 650,
      pricePerLiter: 30.07,
      liters: 21.6162,
      points: 21,
      rawText: rawJson,
      confidence: 'HIGH',
    });
  });

  it('handles JSON wrapped in markdown code fences and string numbers with commas/currency', () => {
    const rawFenced = [
      '```json',
      '{',
      '  "branch": "  PT สาขารังสิต  ",',
      '  "amountBaht": "฿1,250.50",',
      '  "pricePerLiter": "35.45 บาท/ลิตร",',
      '  "liters": "35.2750 ลิตร",',
      '  "points": "35 คะแนน",',
      '  "confidence": "high"',
      '}',
      '```',
    ].join('\n');

    const result = parseOcrJsonResponse(rawFenced);

    expect(result.branch).toBe('PT สาขารังสิต');
    expect(result.amountBaht).toBe(1250.5);
    expect(result.pricePerLiter).toBe(35.45);
    expect(result.liters).toBe(35.275);
    expect(result.points).toBe(35);
    expect(result.confidence).toBe('HIGH');
    expect(result.rawText).toBe(rawFenced);
  });

  it('parses compact unit suffixes without spaces such as 21.62L and 20pts', () => {
    const rawJson = JSON.stringify({
      branch: 'PT ปทุมธานี',
      amountBaht: '650',
      pricePerLiter: null,
      liters: '21.62L',
      points: '20pts',
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result.amountBaht).toBe(650);
    expect(result.liters).toBe(21.62);
    expect(result.pricePerLiter).toBe(Number((650 / 21.62).toFixed(2)));
    expect(result.points).toBe(20);
    expect(result.confidence).toBe('HIGH');
  });

  it('auto-calculates missing liters from amountBaht and pricePerLiter', () => {
    const rawJson = JSON.stringify({
      branch: 'PT ปทุมธานี',
      amountBaht: 650,
      pricePerLiter: 30.07,
      liters: null,
      points: 20,
      confidence: 'HIGH',
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result.amountBaht).toBe(650);
    expect(result.pricePerLiter).toBe(30.07);
    expect(result.liters).toBe(Number((650 / 30.07).toFixed(4)));
  });

  it('auto-calculates missing pricePerLiter from amountBaht and liters', () => {
    const rawJson = JSON.stringify({
      branch: 'บางจาก สุขุมวิท',
      amountBaht: 1000,
      pricePerLiter: null,
      liters: 31.25,
      points: 0,
      confidence: 'MEDIUM',
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result.pricePerLiter).toBe(32);
    expect(result.points).toBe(0);
    expect(result.confidence).toBe('MEDIUM');
  });

  it('auto-calculates missing amountBaht from pricePerLiter and liters', () => {
    const rawJson = JSON.stringify({
      branch: 'Shell พระราม 2',
      amountBaht: null,
      pricePerLiter: 34.5,
      liters: 20,
      points: null,
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result.amountBaht).toBe(690);
    expect(result.confidence).toBe('HIGH');
  });

  it('rejects non-positive fuel values and negative points', () => {
    const rawJson = JSON.stringify({
      branch: 'null',
      amountBaht: -500,
      pricePerLiter: 0,
      liters: 'abc',
      points: -10,
    });

    const result = parseOcrJsonResponse(rawJson);

    expect(result.branch).toBeNull();
    expect(result.amountBaht).toBeNull();
    expect(result.pricePerLiter).toBeNull();
    expect(result.liters).toBeNull();
    expect(result.points).toBeNull();
    expect(result.confidence).toBe('LOW');
  });

  it('handles malformed or non-JSON responses gracefully with LOW confidence', () => {
    const raw = 'ขออภัย ไม่สามารถอ่านข้อมูลจากรูปภาพนี้ได้';
    const result = parseOcrJsonResponse(raw);

    expect(result).toEqual({
      branch: null,
      amountBaht: null,
      pricePerLiter: null,
      liters: null,
      points: null,
      rawText: raw,
      confidence: 'LOW',
    });
  });

  it('handles JSON array responses gracefully as invalid schema', () => {
    const raw = '[1, 2, 3]';
    const result = parseOcrJsonResponse(raw);

    expect(result.amountBaht).toBeNull();
    expect(result.confidence).toBe('LOW');
  });
});

describe('buildOcrConfirmationQuickReply', () => {
  it('returns LINE Quick Reply actions for confirm, edit, and cancel', () => {
    const quickReply = buildOcrConfirmationQuickReply();

    expect(quickReply.items).toHaveLength(3);
    expect(quickReply.items).toEqual([
      {
        type: 'action',
        action: {
          type: 'message',
          label: 'ยืนยันบันทึก',
          text: 'ยืนยันบันทึก',
        },
      },
      {
        type: 'action',
        action: {
          type: 'message',
          label: 'แก้ไขตัวเลข',
          text: 'แก้ไขตัวเลข',
        },
      },
      {
        type: 'action',
        action: {
          type: 'message',
          label: 'ยกเลิก',
          text: 'ยกเลิก',
        },
      },
    ]);
  });
});

describe('LineContentService', () => {
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]);
  const webpBytes = Buffer.from('RIFF1234WEBPdata', 'ascii');

  it('downloads JPEG image content with Bearer authorization header', async () => {
    const mockFetch = vi.fn<FetchFn>().mockResolvedValue(
      createMockResponse({
        ok: true,
        status: 200,
        contentType: 'image/jpeg',
        body: jpegBytes,
      })
    );

    const service = new LineContentService('test-channel-token', mockFetch);
    const result = await service.getImageContent('msg-12345');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api-data.line.me/v2/bot/message/msg-12345/content',
      {
        method: 'GET',
        headers: {
          Authorization: 'Bearer test-channel-token',
        },
      }
    );
    expect(result.mimeType).toBe('image/jpeg');
    expect(result.buffer).toEqual(Buffer.from(jpegBytes));
  });

  it('downloads PNG image content and strips Content-Type parameters', async () => {
    const mockFetch = vi.fn<FetchFn>().mockResolvedValue(
      createMockResponse({
        ok: true,
        status: 200,
        contentType: 'image/png; charset=binary',
        body: pngBytes,
      })
    );

    const service = new LineContentService(
      { channelAccessToken: 'test-token', fetchFn: mockFetch },
      mockFetch
    );
    const result = await service.getImageContent('msg-png-1');

    expect(result.mimeType).toBe('image/png');
    expect(result.buffer).toEqual(Buffer.from(pngBytes));
  });

  it('falls back to magic bytes when Content-Type header is missing or generic', async () => {
    const mockFetch = vi.fn<FetchFn>().mockResolvedValue(
      createMockResponse({
        ok: true,
        status: 200,
        contentType: 'application/octet-stream',
        body: pngBytes,
      })
    );

    const service = new LineContentService('token', mockFetch);
    const result = await service.getImageContent('msg-magic-png');

    expect(result.mimeType).toBe('image/png');
    expect(detectImageMimeType(Buffer.from(webpBytes), null)).toBe('image/webp');
    expect(detectImageMimeType(Buffer.from([0x01, 0x02, 0x03]), null)).toBe(
      'image/jpeg'
    );
  });

  it('throws a descriptive error when LINE Content API returns a non-OK status', async () => {
    const mockFetch = vi.fn<FetchFn>().mockResolvedValue(
      createMockResponse({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      })
    );

    const service = new LineContentService('token', mockFetch);

    await expect(service.getImageContent('missing-msg')).rejects.toThrow(
      /HTTP 404 Not Found/
    );
  });

  it('throws a descriptive error when image buffer is empty', async () => {
    const mockFetch = vi.fn<FetchFn>().mockResolvedValue(
      createMockResponse({
        ok: true,
        status: 200,
        contentType: 'image/jpeg',
        body: new Uint8Array(),
      })
    );

    const service = new LineContentService('token', mockFetch);

    await expect(service.getImageContent('empty-msg')).rejects.toThrow(
      /empty/i
    );
  });

  it('throws when messageId or channelAccessToken is missing', async () => {
    const mockFetch = vi.fn<FetchFn>();
    const service = new LineContentService('token', mockFetch);
    await expect(service.getImageContent('   ')).rejects.toThrow(/messageId/i);

    const unconfigured = new LineContentService('', mockFetch);
    await expect(unconfigured.getImageContent('123')).rejects.toThrow(
      /channelAccessToken/i
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('OcrService', () => {
  it('extracts refill data from an image buffer using injected Gemini generator', async () => {
    const mockGenerate = vi.fn<OcrGenerateFn>().mockResolvedValue(
      JSON.stringify({
        branch: 'PT ปทุมธานี',
        amountBaht: 900,
        pricePerLiter: 30.07,
        liters: null,
        points: 29,
        confidence: 'HIGH',
      })
    );

    const service = new OcrService({
      generateContentFn: mockGenerate,
    });

    const imageBuffer = Buffer.from('fake-fuel-slip-image');
    const result = await service.extractRefillFromImage(
      imageBuffer,
      'image/png'
    );

    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockGenerate).toHaveBeenCalledWith({
      model: DEFAULT_GEMINI_MODEL,
      prompt: OCR_EXTRACTION_PROMPT,
      imageBase64: imageBuffer.toString('base64'),
      mimeType: 'image/png',
    });

    expect(result.branch).toBe('PT ปทุมธานี');
    expect(result.amountBaht).toBe(900);
    expect(result.pricePerLiter).toBe(30.07);
    expect(result.liters).toBe(Number((900 / 30.07).toFixed(4)));
    expect(result.points).toBe(29);
    expect(result.confidence).toBe('HIGH');
  });

  it('supports configuring a custom Gemini model name', async () => {
    const mockGenerate = vi.fn<OcrGenerateFn>().mockResolvedValue(
      JSON.stringify({
        branch: 'PTT พระราม 9',
        amountBaht: 500,
        pricePerLiter: 35.0,
        liters: 14.2857,
        points: null,
        confidence: 'HIGH',
      })
    );

    const service = new OcrService('fake-key', {
      model: 'gemini-2.5-pro',
      generateContentFn: mockGenerate,
    });

    await service.extractRefillFromImage(
      Buffer.from('receipt-bytes'),
      'image/jpeg'
    );

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-2.5-pro',
        mimeType: 'image/jpeg',
      })
    );
  });

  it('throws when given an empty image buffer', async () => {
    const mockGenerate = vi.fn<OcrGenerateFn>();
    const service = new OcrService({ generateContentFn: mockGenerate });

    await expect(
      service.extractRefillFromImage(Buffer.alloc(0), 'image/jpeg')
    ).rejects.toThrow(/empty/i);
    expect(mockGenerate).not.toHaveBeenCalled();
  });
});
