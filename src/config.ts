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
