import { GoogleGenAI } from '@google/genai';
import type { messagingApi } from '@line/bot-sdk';
import type { OcrRefillResult } from '../types';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export interface OcrGenerateParams {
  model: string;
  prompt: string;
  imageBase64: string;
  mimeType: string;
}

export type OcrGenerateFn = (params: OcrGenerateParams) => Promise<string>;

export interface OcrServiceOptions {
  apiKey?: string;
  model?: string;
  generateContentFn?: OcrGenerateFn;
}

export const OCR_EXTRACTION_PROMPT = [
  'You are an expert OCR assistant for Thai fuel refill receipts and mobile loyalty app screenshots (including PT Max Me / Max Card, PTT Blue Card / OR, Bangchak, Shell, Caltex, Esso, and Susco).',
  'Extract fuel refill details from the image and return ONLY a valid JSON object matching this exact schema:',
  '{',
  '  "branch": string | null,',
  '  "amountBaht": number | null,',
  '  "pricePerLiter": number | null,',
  '  "liters": number | null,',
  '  "points": number | null,',
  '  "confidence": "HIGH" | "MEDIUM" | "LOW"',
  '}',
  '',
  'Extraction rules (กติกาการอ่านข้อมูล):',
  '1. "branch": ชื่อปั๊มและสาขา เช่น "PT ปทุมธานี", "PTT สาขาบางนา", "บางจาก รังสิต" (keep Thai/English station & branch name as printed, or null if unavailable).',
  '2. "amountBaht": ยอดเงินที่ชำระค่าน้ำมันทั้งหมดเป็นบาท (Total / Net Amount in THB) as a plain positive number without commas or currency symbols, or null.',
  '3. "pricePerLiter": ราคาน้ำมันต่อลิตร (Unit Price THB/L หรือ ราคา/ลิตร) as a plain positive number, or null.',
  '4. "liters": ปริมาณน้ำมันเป็นลิตร (Volume / Quantity / จำนวนลิตร) as a plain positive number, or null.',
  '5. "points": คะแนนสะสมที่ได้รับจากรายการนี้ (เช่น Max Point / คะแนนที่ได้รับในแอป Max Me หรือ Blue Point) as a non-negative number (not total wallet balance if earned points are shown separately), or null if not shown.',
  '6. "confidence": "HIGH" if key numbers are clearly legible, "MEDIUM" if partially legible or some fields missing, "LOW" if unreadable or not a fuel refill receipt/screenshot.',
  '7. Do NOT guess or fabricate values. Use null for any missing or unreadable field.',
  '8. Output raw JSON only with no markdown or extra commentary.',
].join('\n');

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1] !== undefined) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

function tryParseJsonObject(rawText: string): Record<string, unknown> | null {
  const stripped = stripCodeFences(rawText);
  if (!stripped) {
    return null;
  }

  const candidates: string[] = [stripped];
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = stripped.slice(firstBrace, lastBrace + 1);
    if (sliced !== stripped) {
      candidates.push(sliced);
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (
        parsed !== null &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed)
      ) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }

  return null;
}

function parseBranch(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower === 'null' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === '-'
  ) {
    return null;
  }
  return trimmed;
}

function coerceNumericValue(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }

  const cleaned = value
    .replace(/,/g, '')
    .replace(/฿/g, '')
    .replace(/บาท\/ลิตร/gi, '')
    .replace(/thb\/l/gi, '')
    .replace(/บาท/gi, '')
    .replace(/บ\./gi, '')
    .replace(/thb/gi, '')
    .replace(/ลิตร/gi, '')
    .replace(/ล\./gi, '')
    .replace(/liters?/gi, '')
    .replace(/litres?/gi, '')
    .replace(/คะแนน/gi, '')
    .replace(/แต้ม/gi, '')
    .replace(/points?/gi, '')
    .replace(/pts?/gi, '')
    .replace(/\/l\b/gi, '')
    .replace(/(?:\b|(?<=\d))l\b/gi, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned || !/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePositiveNumber(value: unknown): number | null {
  const num = coerceNumericValue(value);
  if (num === null || num <= 0) {
    return null;
  }
  return num;
}

function parseNonNegativeNumber(value: unknown): number | null {
  const num = coerceNumericValue(value);
  if (num === null || num < 0) {
    return null;
  }
  return num;
}

function parseConfidence(
  value: unknown,
  amountBaht: number | null,
  pricePerLiter: number | null,
  liters: number | null
): 'HIGH' | 'MEDIUM' | 'LOW' {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase();
    if (upper === 'HIGH' || upper === 'MEDIUM' || upper === 'LOW') {
      return upper;
    }
  }

  if (amountBaht !== null && pricePerLiter !== null && liters !== null) {
    return 'HIGH';
  }
  if (amountBaht !== null || pricePerLiter !== null || liters !== null) {
    return 'MEDIUM';
  }
  return 'LOW';
}

/**
 * Parses raw text output from Gemini OCR into a normalized OcrRefillResult,
 * stripping markdown fences, coercing numeric strings, validating positive
 * numbers, and deriving any single missing fuel metric automatically.
 */
export function parseOcrJsonResponse(rawText: string): OcrRefillResult {
  const parsed = tryParseJsonObject(rawText);

  if (!parsed) {
    return {
      branch: null,
      amountBaht: null,
      pricePerLiter: null,
      liters: null,
      points: null,
      rawText,
      confidence: 'LOW',
    };
  }

  const branch = parseBranch(parsed.branch);
  let amountBaht = parsePositiveNumber(parsed.amountBaht);
  let pricePerLiter = parsePositiveNumber(parsed.pricePerLiter);
  let liters = parsePositiveNumber(parsed.liters);
  const points = parseNonNegativeNumber(parsed.points);

  if (amountBaht !== null && pricePerLiter !== null && liters === null) {
    liters = Number((amountBaht / pricePerLiter).toFixed(4));
  } else if (amountBaht !== null && liters !== null && pricePerLiter === null) {
    pricePerLiter = Number((amountBaht / liters).toFixed(2));
  } else if (pricePerLiter !== null && liters !== null && amountBaht === null) {
    amountBaht = Number((pricePerLiter * liters).toFixed(2));
  }

  const confidence = parseConfidence(
    parsed.confidence,
    amountBaht,
    pricePerLiter,
    liters
  );

  return {
    branch,
    amountBaht,
    pricePerLiter,
    liters,
    points,
    rawText,
    confidence,
  };
}

/**
 * Builds LINE Quick Reply items for confirming, editing, or cancelling an OCR refill draft.
 */
export function buildOcrConfirmationQuickReply(): messagingApi.QuickReply {
  return {
    items: [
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
    ],
  };
}

export class OcrService {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly generateContentFn?: OcrGenerateFn;
  private client: GoogleGenAI | null = null;

  constructor(
    apiKeyOrOptions: string | OcrServiceOptions = {},
    options?: Omit<OcrServiceOptions, 'apiKey'>
  ) {
    if (typeof apiKeyOrOptions === 'string') {
      this.apiKey = apiKeyOrOptions;
      this.model = options?.model ?? DEFAULT_GEMINI_MODEL;
      this.generateContentFn = options?.generateContentFn;
    } else {
      this.apiKey = apiKeyOrOptions.apiKey ?? '';
      this.model = apiKeyOrOptions.model ?? DEFAULT_GEMINI_MODEL;
      this.generateContentFn = apiKeyOrOptions.generateContentFn;
    }
  }

  private getClient(): GoogleGenAI {
    if (!this.client) {
      if (!this.apiKey) {
        throw new Error('GEMINI_API_KEY is not configured for OcrService.');
      }
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
    return this.client;
  }

  /**
   * Sends an inline base64 fuel receipt or Max Me app screenshot to Gemini
   * and returns the parsed, normalized OcrRefillResult.
   */
  async extractRefillFromImage(
    imageBuffer: Buffer,
    mimeType: string
  ): Promise<OcrRefillResult> {
    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error('Image buffer is empty and cannot be analyzed by OCR.');
    }

    const normalizedMimeType = mimeType?.trim() || 'image/jpeg';
    const imageBase64 = imageBuffer.toString('base64');

    let rawText: string;

    if (this.generateContentFn) {
      rawText = await this.generateContentFn({
        model: this.model,
        prompt: OCR_EXTRACTION_PROMPT,
        imageBase64,
        mimeType: normalizedMimeType,
      });
    } else {
      const ai = this.getClient();
      const response = await ai.models.generateContent({
        model: this.model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: OCR_EXTRACTION_PROMPT },
              {
                inlineData: {
                  data: imageBase64,
                  mimeType: normalizedMimeType,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });
      rawText = response.text ?? '';
    }

    return parseOcrJsonResponse(rawText);
  }
}
