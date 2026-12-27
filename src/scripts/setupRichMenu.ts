import fs from 'node:fs';
import path from 'node:path';
import { messagingApi } from '@line/bot-sdk';
import { config } from '../config';
import {
  buildFuelTrackerRichMenuRequest,
  generateRichMenuSvg,
} from '../flex-messages/richMenuConfig';

export interface SetupRichMenuOptions {
  dryRun?: boolean;
  imagePath?: string;
  outputSvgPath?: string;
  channelAccessToken?: string;
}

export async function runSetupRichMenu(options: SetupRichMenuOptions = {}): Promise<{
  richMenuId?: string;
  svgPath: string;
  dryRun: boolean;
}> {
  const dryRun = options.dryRun ?? false;
  const outputSvgPath = path.resolve(
    options.outputSvgPath ?? path.join(process.cwd(), 'assets', 'rich-menu-template.svg')
  );
  const request = buildFuelTrackerRichMenuRequest();

  fs.mkdirSync(path.dirname(outputSvgPath), { recursive: true });
  fs.writeFileSync(outputSvgPath, generateRichMenuSvg(), 'utf8');

  if (dryRun) {
    console.log('[setup:richmenu] Dry-run mode enabled (no LINE API calls made).');
    console.log(`[setup:richmenu] Saved Rich Menu SVG template to: ${outputSvgPath}`);
    console.log('[setup:richmenu] Rich Menu JSON payload:');
    console.log(JSON.stringify(request, null, 2));
    return { svgPath: outputSvgPath, dryRun: true };
  }

  const token = options.channelAccessToken ?? config.channelAccessToken;
  if (!token) {
    throw new Error(
      'CHANNEL_ACCESS_TOKEN is required to register a Rich Menu. Set it in .env or run with --dry-run.'
    );
  }

  const client = new messagingApi.MessagingApiClient({ channelAccessToken: token });
  const blobClient = new messagingApi.MessagingApiBlobClient({ channelAccessToken: token });

  const created = await client.createRichMenu(request);
  const richMenuId = created.richMenuId;
  console.log(`[setup:richmenu] Created Rich Menu: ${richMenuId}`);

  if (options.imagePath) {
    const resolvedImage = path.resolve(options.imagePath);
    const imageBuffer = fs.readFileSync(resolvedImage);
    const ext = path.extname(resolvedImage).toLowerCase();
    const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
    const blob = new Blob([imageBuffer], { type: mimeType });
    await blobClient.setRichMenuImage(richMenuId, blob);
    console.log(`[setup:richmenu] Uploaded Rich Menu image from: ${resolvedImage}`);

    await client.setDefaultRichMenu(richMenuId);
    console.log(`[setup:richmenu] Activated default Rich Menu: ${richMenuId}`);
  } else {
    console.log(
      `[setup:richmenu] SVG template saved at ${outputSvgPath}. Convert it to PNG (2500x1686) and re-run with --image <path.png> to upload & activate as default Rich Menu.`
    );
  }

  return { richMenuId, svgPath: outputSvgPath, dryRun: false };
}

function parseCliArgs(argv: string[]): SetupRichMenuOptions {
  const options: SetupRichMenuOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--image' && argv[i + 1]) {
      options.imagePath = argv[i + 1];
      i += 1;
    } else if (arg === '--svg-out' && argv[i + 1]) {
      options.outputSvgPath = argv[i + 1];
      i += 1;
    }
  }
  return options;
}

if (require.main === module) {
  runSetupRichMenu(parseCliArgs(process.argv.slice(2))).catch((err: unknown) => {
    console.error('[setup:richmenu] Failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
