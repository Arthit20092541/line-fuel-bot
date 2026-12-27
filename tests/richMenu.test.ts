import { describe, expect, it } from 'vitest';
import {
  RICH_MENU_HEIGHT,
  RICH_MENU_TILES,
  RICH_MENU_WIDTH,
  buildFuelTrackerRichMenuRequest,
  generateRichMenuSvg,
} from '../src/flex-messages/richMenuConfig';

describe('LINE Rich Menu configuration', () => {
  it('defines a valid 2500x1686 2x3 Rich Menu with 6 non-overlapping areas', () => {
    const menu = buildFuelTrackerRichMenuRequest();

    expect(menu.size).toEqual({ width: RICH_MENU_WIDTH, height: RICH_MENU_HEIGHT });
    expect(menu.selected).toBe(true);
    expect(menu.chatBarText.length).toBeLessThanOrEqual(14);
    expect(menu.areas).toHaveLength(6);

    // Verify all areas fit inside bounds and cover full canvas area cleanly
    let totalArea = 0;
    for (const area of menu.areas) {
      const { x, y, width, height } = area.bounds;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(x + width).toBeLessThanOrEqual(RICH_MENU_WIDTH);
      expect(y + height).toBeLessThanOrEqual(RICH_MENU_HEIGHT);
      totalArea += width * height;

      expect(area.action.type).toBe('message');
      if (area.action.type === 'message') {
        expect((area.action.label ?? '').length).toBeLessThanOrEqual(20);
        expect(area.action.text.trim().length).toBeGreaterThan(0);
      }
    }

    expect(totalArea).toBe(RICH_MENU_WIDTH * RICH_MENU_HEIGHT);
  });

  it('wires all 6 core bot commands', () => {
    const commands = RICH_MENU_TILES.map((t) => t.commandText);
    expect(commands).toEqual([
      'เริ่มทริป',
      'เติมน้ำมัน',
      'จบทริป & สรุปผล',
      'ตั้งค่ารถ',
      'ประวัติ 5 ทริปล่าสุด',
      'เมนู',
    ]);
  });

  it('generates a valid SVG template with Thai labels', () => {
    const svg = generateRichMenuSvg();
    expect(svg).toContain('<svg');
    expect(svg).toContain(`width="${RICH_MENU_WIDTH}"`);
    expect(svg).toContain(`height="${RICH_MENU_HEIGHT}"`);
    expect(svg).toContain('เริ่มทริป');
    expect(svg).toContain('เติมน้ำมัน');
    expect(svg).toContain('จบทริป');
  });
});
