import type { messagingApi } from '@line/bot-sdk';
import { THEME } from './theme';

export const RICH_MENU_WIDTH = 2500;
export const RICH_MENU_HEIGHT = 1686;

export interface RichMenuTile {
  title: string;
  subtitle: string;
  icon: string;
  commandText: string;
  accentBg: string;
  textColor: string;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

const COL_WIDTHS = [833, 834, 833] as const;
const ROW_HEIGHT = 843;

export const RICH_MENU_TILES: RichMenuTile[] = [
  {
    title: 'เริ่มทริป',
    subtitle: 'บันทึกไมล์และน้ำมันเริ่มต้น',
    icon: '🚗',
    commandText: 'เริ่มทริป',
    accentBg: THEME.primaryGreen,
    textColor: THEME.white,
    bounds: { x: 0, y: 0, width: COL_WIDTHS[0], height: ROW_HEIGHT },
  },
  {
    title: 'เติมน้ำมัน',
    subtitle: 'กรอกเองหรือส่งรูปสลิป',
    icon: '⛽',
    commandText: 'เติมน้ำมัน',
    accentBg: THEME.accentYellow,
    textColor: THEME.deepForestGreen,
    bounds: { x: COL_WIDTHS[0], y: 0, width: COL_WIDTHS[1], height: ROW_HEIGHT },
  },
  {
    title: 'จบทริป',
    subtitle: 'คำนวณ กม./ลิตร & บาท/กม.',
    icon: '🏁',
    commandText: 'จบทริป & สรุปผล',
    accentBg: THEME.deepForestGreen,
    textColor: THEME.white,
    bounds: {
      x: COL_WIDTHS[0] + COL_WIDTHS[1],
      y: 0,
      width: COL_WIDTHS[2],
      height: ROW_HEIGHT,
    },
  },
  {
    title: 'ตั้งค่ารถ',
    subtitle: 'ขนาดถัง (ลิตร) / จำนวนขีด',
    icon: '⚙️',
    commandText: 'ตั้งค่ารถ',
    accentBg: THEME.softMint,
    textColor: THEME.deepForestGreen,
    bounds: { x: 0, y: ROW_HEIGHT, width: COL_WIDTHS[0], height: ROW_HEIGHT },
  },
  {
    title: 'ประวัติ 5 ทริป',
    subtitle: 'ดูสถิติย้อนหลัง 5 ทริปล่าสุด',
    icon: '📊',
    commandText: 'ประวัติ 5 ทริปล่าสุด',
    accentBg: THEME.softCreamYellow,
    textColor: THEME.deepForestGreen,
    bounds: { x: COL_WIDTHS[0], y: ROW_HEIGHT, width: COL_WIDTHS[1], height: ROW_HEIGHT },
  },
  {
    title: 'เมนูหลัก',
    subtitle: 'ดูสถานะทริปปัจจุบัน',
    icon: '📋',
    commandText: 'เมนู',
    accentBg: THEME.white,
    textColor: THEME.deepForestGreen,
    bounds: {
      x: COL_WIDTHS[0] + COL_WIDTHS[1],
      y: ROW_HEIGHT,
      width: COL_WIDTHS[2],
      height: ROW_HEIGHT,
    },
  },
];

export function buildFuelTrackerRichMenuRequest(): messagingApi.RichMenuRequest {
  return {
    size: {
      width: RICH_MENU_WIDTH,
      height: RICH_MENU_HEIGHT,
    },
    selected: true,
    name: 'Fuel Tracker Main Rich Menu',
    chatBarText: 'เมนูน้ำมัน ⛽',
    areas: RICH_MENU_TILES.map((tile) => ({
      bounds: tile.bounds,
      action: {
        type: 'message',
        label: tile.title,
        text: tile.commandText,
      },
    })),
  };
}

export function generateRichMenuSvg(): string {
  const cards = RICH_MENU_TILES.map((tile) => {
    const pad = 28;
    const rx = tile.bounds.x + pad;
    const ry = tile.bounds.y + pad;
    const rw = tile.bounds.width - pad * 2;
    const rh = tile.bounds.height - pad * 2;
    const cx = tile.bounds.x + tile.bounds.width / 2;
    const cy = tile.bounds.y + tile.bounds.height / 2;

    return `
  <g>
    <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="48" fill="${tile.accentBg}" stroke="#E2E8F0" stroke-width="6" />
    <text x="${cx}" y="${cy - 80}" text-anchor="middle" font-size="140" font-family="sans-serif">${tile.icon}</text>
    <text x="${cx}" y="${cy + 65}" text-anchor="middle" font-size="76" font-weight="700" fill="${tile.textColor}" font-family="sans-serif">${tile.title}</text>
    <text x="${cx}" y="${cy + 145}" text-anchor="middle" font-size="38" fill="${tile.textColor}" opacity="0.88" font-family="sans-serif">${tile.subtitle}</text>
  </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${RICH_MENU_WIDTH}" height="${RICH_MENU_HEIGHT}" viewBox="0 0 ${RICH_MENU_WIDTH} ${RICH_MENU_HEIGHT}">
  <rect width="100%" height="100%" fill="#F8FAFC" />${cards}
</svg>
`;
}
