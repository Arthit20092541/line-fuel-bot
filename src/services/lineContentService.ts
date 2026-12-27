export interface ImageContent {
  buffer: Buffer;
  mimeType: string;
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  statusText: string;
  headers: {
    get(name: string): string | null;
  };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type FetchFn = (
  input: string,
  init?: RequestInit
) => Promise<FetchResponseLike>;

export interface LineContentServiceOptions {
  channelAccessToken: string;
  fetchFn?: FetchFn;
  apiBaseUrl?: string;
}

const DEFAULT_LINE_DATA_API_BASE = 'https://api-data.line.me';

/**
 * Detects image MIME type from HTTP Content-Type header, falling back to
 * magic-byte inspection (PNG, JPEG, WebP) and finally defaulting to image/jpeg.
 */
export function detectImageMimeType(
  buffer: Buffer,
  contentTypeHeader?: string | null
): string {
  if (contentTypeHeader) {
    const normalized = contentTypeHeader.split(';')[0]?.trim().toLowerCase();
    if (normalized === 'image/jpg') {
      return 'image/jpeg';
    }
    if (
      normalized &&
      normalized.startsWith('image/') &&
      normalized !== 'image/*'
    ) {
      return normalized;
    }
  }

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG magic bytes: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  // WebP magic bytes: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return 'image/jpeg';
}

export class LineContentService {
  private readonly channelAccessToken: string;
  private readonly fetchFn: FetchFn;
  private readonly apiBaseUrl: string;

  constructor(
    channelAccessTokenOrOptions: string | LineContentServiceOptions,
    fetchFn: FetchFn = fetch
  ) {
    if (typeof channelAccessTokenOrOptions === 'string') {
      this.channelAccessToken = channelAccessTokenOrOptions;
      this.fetchFn = fetchFn;
      this.apiBaseUrl = DEFAULT_LINE_DATA_API_BASE;
    } else {
      this.channelAccessToken = channelAccessTokenOrOptions.channelAccessToken;
      this.fetchFn = channelAccessTokenOrOptions.fetchFn ?? fetchFn;
      this.apiBaseUrl =
        channelAccessTokenOrOptions.apiBaseUrl ?? DEFAULT_LINE_DATA_API_BASE;
    }
  }

  /**
   * Downloads binary image content for a LINE message ID from the LINE Content API.
   */
  async getImageContent(messageId: string): Promise<ImageContent> {
    const trimmedId = messageId.trim();
    if (!trimmedId) {
      throw new Error('LINE messageId is required to download image content.');
    }

    if (!this.channelAccessToken) {
      throw new Error(
        'LINE channelAccessToken is not configured for LineContentService.'
      );
    }

    const url = `${this.apiBaseUrl}/v2/bot/message/${encodeURIComponent(trimmedId)}/content`;
    const response = await this.fetchFn(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.channelAccessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(
        `Failed to fetch LINE image content for message ${trimmedId}: HTTP ${response.status} ${response.statusText}`.trim()
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      throw new Error(
        `LINE image content for message ${trimmedId} was empty (0 bytes).`
      );
    }

    const mimeType = detectImageMimeType(
      buffer,
      response.headers.get('content-type')
    );

    return { buffer, mimeType };
  }
}
