import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  port: number;
  channelAccessToken: string;
  channelSecret: string;
  geminiApiKey: string;
  dbPath: string;
}

const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);

export const config: AppConfig = {
  port: Number.isNaN(parsedPort) ? 3000 : parsedPort,
  channelAccessToken: process.env.CHANNEL_ACCESS_TOKEN ?? '',
  channelSecret: process.env.CHANNEL_SECRET ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  dbPath: process.env.DB_PATH ?? './data/fuel-tracker.sqlite',
};

export function getMissingConfigWarnings(cfg: AppConfig = config): string[] {
  const warnings: string[] = [];
  if (!cfg.channelAccessToken) {
    warnings.push('CHANNEL_ACCESS_TOKEN is not set (LINE reply & image download disabled)');
  }
  if (!cfg.channelSecret) {
    warnings.push('CHANNEL_SECRET is not set (POST /webhook will reject requests)');
  }
  if (!cfg.geminiApiKey) {
    warnings.push('GEMINI_API_KEY is not set (slip image OCR disabled)');
  }
  return warnings;
}
