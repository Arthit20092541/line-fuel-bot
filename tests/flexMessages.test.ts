import { describe, expect, it } from 'vitest';
import type { messagingApi } from '@line/bot-sdk';
import {
  THEME,
  buildHistoryFlex,
  buildMainMenuFlex,
  buildOcrConfirmMessage,
  buildRefillReceiptFlex,
  buildTripSummaryFlex,
} from '../src/flex-messages';
import type {
  FuelCalculationResult,
  MainMenuFlexData,
  OcrRefillResult,
  Refill,
  RefillReceiptFlexData,
  Trip,
  TripSummaryFlexData,
  Vehicle,
} from '../src/types';

function collectTexts(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== 'object') {
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectTexts(item, out);
    }
    return out;
  }
  const record = node as Record<string, unknown>;
  if (record.type === 'text' && typeof record.text === 'string') {
    out.push(record.text);
  }
  for (const val of Object.values(record)) {
    collectTexts(val, out);
  }
  return out;
}

function collectButtons(
  node: unknown,
  out: Array<{ label?: string; text?: string; style?: string; color?: string }> = [],
): Array<{ label?: string; text?: string; style?: string; color?: string }> {
  if (!node || typeof node !== 'object') {
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectButtons(item, out);
    }
    return out;
  }
  const record = node as Record<string, unknown>;
  if (record.type === 'button' && record.action && typeof record.action === 'object') {
    const action = record.action as Record<string, unknown>;
    out.push({
      label: typeof action.label === 'string' ? action.label : undefined,
      text: typeof action.text === 'string' ? action.text : undefined,
      style: typeof record.style === 'string' ? record.style : undefined,
      color: typeof record.color === 'string' ? record.color : undefined,
    });
  }
  for (const val of Object.values(record)) {
    collectButtons(val, out);
  }
  return out;
}

function assertValidFlexNode(node: unknown): void {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      assertValidFlexNode(item);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  if (record.type === 'text') {
    expect(typeof record.text).toBe('string');
    expect((record.text as string).trim().length).toBeGreaterThan(0);
  }
  if (record.type === 'box') {
    expect(['horizontal', 'vertical', 'baseline']).toContain(record.layout);
    expect(Array.isArray(record.contents)).toBe(true);
  }
  if (record.type === 'message') {
    if (typeof record.label === 'string') {
      expect(record.label.length).toBeGreaterThan(0);
      expect(record.label.length).toBeLessThanOrEqual(20);
    }
    expect(typeof record.text).toBe('string');
    expect((record.text as string).length).toBeGreaterThan(0);
  }
  for (const val of Object.values(record)) {
    assertValidFlexNode(val);
  }
}

function assertValidFlexMessage(msg: messagingApi.FlexMessage): void {
  expect(msg.type).toBe('flex');
  expect(typeof msg.altText).toBe('string');
  expect(msg.altText.trim().length).toBeGreaterThan(0);
  expect(msg.altText.length).toBeLessThanOrEqual(400);
  expect(['bubble', 'carousel']).toContain(msg.contents.type);

  assertValidFlexNode(msg.contents);

  if (msg.quickReply?.items) {
    expect(msg.quickReply.items.length).toBeGreaterThan(0);
    expect(msg.quickReply.items.length).toBeLessThanOrEqual(13);
    for (const item of msg.quickReply.items) {
      expect(item.type).toBe('action');
      assertValidFlexNode(item.action);
    }
  }
}

const sampleVehicle: Vehicle = {
  id: 1,
  userId: 1,
  name: 'Toyota Yaris Ativ',
  tankCapacityLiters: 40,
  gaugeBars: 10,
  isDefault: true,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
};

const sampleActiveTrip: Trip = {
  id: 10,
  userId: 1,
  vehicleId: 1,
  name: 'กรุงเทพ - เชียงใหม่',
  status: 'ACTIVE',
  startOdometer: 143240,
  endOdometer: null,
  startFuelLiters: 40,
  endFuelLiters: null,
  startedAt: '2026-12-20T06:00:00.000Z',
  endedAt: null,
};

const sampleCompletedTrip: Trip = {
  ...sampleActiveTrip,
  status: 'COMPLETED',
  endOdometer: 144932,
  endFuelLiters: 24,
  endedAt: '2026-12-22T18:30:00.000Z',
};

const sampleRefills: Refill[] = [
  {
    id: 101,
    tripId: 10,
    branch: 'ปตท. นครสวรรค์',
    amountBaht: 650,
    pricePerLiter: 30.07,
    liters: 21.62,
    points: 20,
    source: 'OCR',
    createdAt: '2026-12-20T11:30:00.000Z',
  },
  {
    id: 102,
    tripId: 10,
    branch: 'บางจาก ลำปาง',
    amountBaht: 900,
    pricePerLiter: 30.07,
    liters: 29.93,
    points: 30,
    source: 'MANUAL',
    createdAt: '2026-12-21T15:00:00.000Z',
  },
];

const sampleCalculation: FuelCalculationResult = {
  totalDistanceKm: 1692,
  totalRefillLiters: 51.55,
  totalRefillCostBaht: 1550,
  totalAvailableFuelLiters: 91.55,
  actualFuelUsedLiters: 67.55,
  averageFuelPricePerLiter: 30.07,
  actualFuelCostBaht: 2031.12,
  fuelEfficiencyKmPerLiter: 25.05,
  costPerKmBaht: 1.2,
};

describe('LINE Flex Message Builders (Green-Yellow-White Theme)', () => {
  describe('buildMainMenuFlex', () => {
    it('renders ready-to-start menu when user has no vehicle and no active trip', () => {
      const data: MainMenuFlexData = {
        userName: 'สมชาย',
        vehicle: null,
        activeTrip: null,
        refillCount: 0,
        totalRefillBaht: 0,
        totalRefillLiters: 0,
      };

      const msg = buildMainMenuFlex(data);
      assertValidFlexMessage(msg);
      expect(msg.contents.type).toBe('bubble');

      const bubble = msg.contents as messagingApi.FlexBubble;
      expect(bubble.header?.backgroundColor).toBe(THEME.deepForestGreen);
      expect(bubble.body?.backgroundColor).toBe(THEME.white);

      const texts = collectTexts(msg.contents);
      expect(texts.some((t) => t.includes('Fuel Tracker'))).toBe(true);
      expect(texts.some((t) => t.includes('ยังไม่ตั้งค่ารถ'))).toBe(true);
      expect(texts.some((t) => t.includes('พร้อมเริ่มทริป'))).toBe(true);

      const buttons = collectButtons(msg.contents);
      const startBtn = buttons.find((b) => b.label === 'เริ่มทริป');
      expect(startBtn).toBeDefined();
      expect(startBtn?.style).toBe('primary');
      expect(startBtn?.color).toBe(THEME.primaryGreen);
      expect(buttons.some((b) => b.label === 'ตั้งค่ารถ')).toBe(true);
      expect(buttons.some((b) => b.label === 'ประวัติ 5 ทริปล่าสุด')).toBe(true);
      expect(buttons.some((b) => b.label === 'เติมน้ำมัน')).toBe(false);
      expect(buttons.some((b) => b.label === 'จบทริป')).toBe(false);
    });

    it('renders active trip status and refill/end-trip controls when trip is active', () => {
      const data: MainMenuFlexData = {
        vehicle: sampleVehicle,
        activeTrip: sampleActiveTrip,
        refillCount: 2,
        totalRefillBaht: 1550,
        totalRefillLiters: 51.55,
      };

      const msg = buildMainMenuFlex(data);
      assertValidFlexMessage(msg);

      const texts = collectTexts(msg.contents);
      expect(texts.some((t) => t.includes('Toyota Yaris Ativ'))).toBe(true);
      expect(texts.some((t) => t.includes('40L • 10 ขีด'))).toBe(true);
      expect(texts.some((t) => t.includes('กรุงเทพ - เชียงใหม่'))).toBe(true);
      expect(texts.some((t) => t.includes('143,240 กม.'))).toBe(true);
      expect(texts.some((t) => t.includes('40.00 ลิตร'))).toBe(true);
      expect(texts.some((t) => t.includes('2 ครั้ง'))).toBe(true);
      expect(texts.some((t) => t.includes('1,550.00 บาท'))).toBe(true);
      expect(texts.some((t) => t.includes('51.55 ลิตร'))).toBe(true);

      const buttons = collectButtons(msg.contents);
      const refillBtn = buttons.find((b) => b.label === 'เติมน้ำมัน');
      const endBtn = buttons.find((b) => b.label === 'จบทริป');
      expect(refillBtn).toBeDefined();
      expect(refillBtn?.color).toBe(THEME.accentYellow);
      expect(endBtn).toBeDefined();
      expect(endBtn?.color).toBe(THEME.emeraldGreen);
      expect(buttons.some((b) => b.label === 'ตั้งค่ารถ')).toBe(true);
      expect(buttons.some((b) => b.label === 'ประวัติ 5 ทริปล่าสุด')).toBe(true);
      expect(msg.quickReply?.items?.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('buildRefillReceiptFlex', () => {
    it('renders OCR refill receipt with points and cumulative yellow summary box', () => {
      const data: RefillReceiptFlexData = {
        tripName: 'กรุงเทพ - เชียงใหม่',
        refillIndex: 1,
        latestRefill: sampleRefills[0],
        cumulativeRefillCount: 1,
        cumulativeLiters: 21.62,
        cumulativeBaht: 650,
        cumulativePoints: 20,
      };

      const msg = buildRefillReceiptFlex(data);
      assertValidFlexMessage(msg);

      const texts = collectTexts(msg.contents);
      expect(texts).toContain('#1');
      expect(texts).toContain('OCR');
      expect(texts).toContain('ปตท. นครสวรรค์');
      expect(texts.some((t) => t.includes('650.00 บาท'))).toBe(true);
      expect(texts.some((t) => t.includes('30.07 บาท/ลิตร'))).toBe(true);
      expect(texts.some((t) => t.includes('21.62 ลิตร'))).toBe(true);
      expect(texts.some((t) => t.includes('+20 แต้ม'))).toBe(true);
      expect(texts).toContain('1 รอบ');
      expect(texts.some((t) => t.includes('20 แต้ม'))).toBe(true);

      const buttons = collectButtons(msg.contents);
      expect(buttons.some((b) => b.label === 'เติมน้ำมันเพิ่ม')).toBe(true);
      expect(buttons.some((b) => b.label === 'จบทริป & สรุปผล')).toBe(true);
    });

    it('falls back to "ไม่ระบุสาขา" and Manual badge when branch and points are null', () => {
      const manualRefill: Refill = {
        ...sampleRefills[1],
        branch: null,
        points: null,
        source: 'MANUAL',
      };

      const msg = buildRefillReceiptFlex({
        tripName: 'ทริปหัวหิน',
        refillIndex: 2,
        latestRefill: manualRefill,
        cumulativeRefillCount: 2,
        cumulativeLiters: 51.55,
        cumulativeBaht: 1550,
        cumulativePoints: 20,
      });

      assertValidFlexMessage(msg);
      const texts = collectTexts(msg.contents);
      expect(texts).toContain('#2');
      expect(texts).toContain('Manual');
      expect(texts).toContain('ไม่ระบุสาขา');
      expect(texts).toContain('2 รอบ');
      expect(texts.some((t) => t.includes('แต้มสะสมรอบนี้'))).toBe(false);
    });
  });

  describe('buildTripSummaryFlex', () => {
    it('renders hero KPI cards, trip metrics, and refill breakdown', () => {
      const data: TripSummaryFlexData = {
        trip: sampleCompletedTrip,
        vehicle: sampleVehicle,
        refills: sampleRefills,
        calculation: sampleCalculation,
      };

      const msg = buildTripSummaryFlex(data);
      assertValidFlexMessage(msg);

      const texts = collectTexts(msg.contents);
      expect(texts).toContain('อัตราสิ้นเปลือง');
      expect(texts).toContain('25.05');
      expect(texts).toContain('กม./ลิตร');
      expect(texts).toContain('ค่าน้ำมันเฉลี่ย');
      expect(texts).toContain('1.20');
      expect(texts).toContain('บาท/กม.');

      expect(texts.some((t) => t.includes('1,692 กม.'))).toBe(true);
      expect(texts.some((t) => t.includes('143,240'))).toBe(true);
      expect(texts.some((t) => t.includes('144,932'))).toBe(true);
      expect(texts.some((t) => t.includes('67.55 ลิตร'))).toBe(true);
      expect(texts.some((t) => t.includes('2,031.12 บาท'))).toBe(true);
      expect(texts.some((t) => t.includes('30.07 บ./ลิตร'))).toBe(true);

      expect(texts.some((t) => t.includes('#1 ปตท. นครสวรรค์'))).toBe(true);
      expect(texts.some((t) => t.includes('#2 บางจาก ลำปาง'))).toBe(true);
      expect(texts.some((t) => t.includes('รวมเติม 2 ครั้ง'))).toBe(true);
      expect(texts.some((t) => t.includes('+50 แต้ม'))).toBe(true);

      const buttons = collectButtons(msg.contents);
      expect(buttons.some((b) => b.label === 'เริ่มทริปใหม่')).toBe(true);
      expect(buttons.some((b) => b.label === 'ประวัติ 5 ทริปล่าสุด')).toBe(true);
    });

    it('handles trip with zero refills gracefully', () => {
      const msg = buildTripSummaryFlex({
        trip: sampleCompletedTrip,
        vehicle: sampleVehicle,
        refills: [],
        calculation: {
          ...sampleCalculation,
          totalRefillLiters: 0,
          totalRefillCostBaht: 0,
          averageFuelPricePerLiter: 0,
          actualFuelCostBaht: 0,
          costPerKmBaht: 0,
        },
      });

      assertValidFlexMessage(msg);
      const texts = collectTexts(msg.contents);
      expect(texts.some((t) => t.includes('ไม่มีการเติมน้ำมันระหว่างทริป'))).toBe(true);
    });
  });

  describe('buildHistoryFlex', () => {
    it('renders empty state bubble when no completed trips exist', () => {
      const msg = buildHistoryFlex([]);
      assertValidFlexMessage(msg);
      expect(msg.contents.type).toBe('bubble');
      const texts = collectTexts(msg.contents);
      expect(texts.some((t) => t.includes('ยังไม่มีประวัติทริป'))).toBe(true);
    });

    it('renders a single bubble when exactly 1 trip is provided', () => {
      const msg = buildHistoryFlex([
        {
          trip: sampleCompletedTrip,
          vehicle: sampleVehicle,
          calculation: sampleCalculation,
        },
      ]);
      assertValidFlexMessage(msg);
      expect(msg.contents.type).toBe('bubble');

      const texts = collectTexts(msg.contents);
      expect(texts.some((t) => t.includes('กรุงเทพ - เชียงใหม่'))).toBe(true);
      expect(texts.some((t) => t.includes('25.05'))).toBe(true);
      expect(texts.some((t) => t.includes('1.20'))).toBe(true);
      expect(texts.some((t) => t.includes('1,692 กม.'))).toBe(true);
      expect(texts.some((t) => t.includes('2,031.12 บาท'))).toBe(true);
    });

    it('renders a carousel capped at 5 bubbles when more than 5 trips are provided', () => {
      const items = Array.from({ length: 7 }, (_, i) => ({
        trip: {
          ...sampleCompletedTrip,
          id: i + 1,
          name: `ทริปที่ ${i + 1}`,
        },
        vehicle: sampleVehicle,
        calculation: sampleCalculation,
      }));

      const msg = buildHistoryFlex(items);
      assertValidFlexMessage(msg);
      expect(msg.contents.type).toBe('carousel');

      const carousel = msg.contents as messagingApi.FlexCarousel;
      expect(carousel.contents).toHaveLength(5);
      const texts = collectTexts(carousel);
      expect(texts).toContain('ทริปที่ 1');
      expect(texts).toContain('ทริปที่ 5');
      expect(texts).not.toContain('ทริปที่ 6');
    });
  });

  describe('buildOcrConfirmMessage', () => {
    it('renders complete OCR preview with all fields and exact 3 Quick Reply items', () => {
      const ocr: OcrRefillResult = {
        branch: 'ปตท. สาขาบางนา',
        amountBaht: 900,
        pricePerLiter: 30.07,
        liters: 29.93,
        points: 30,
        confidence: 'HIGH',
      };

      const msg = buildOcrConfirmMessage(ocr);
      assertValidFlexMessage(msg);

      const texts = collectTexts(msg.contents);
      expect(texts).toContain('สาขา');
      expect(texts).toContain('ปตท. สาขาบางนา');
      expect(texts).toContain('ยอดเงิน');
      expect(texts).toContain('900.00 บาท');
      expect(texts).toContain('ราคา/ลิตร');
      expect(texts).toContain('30.07 บาท/ลิตร');
      expect(texts).toContain('จำนวนลิตร');
      expect(texts).toContain('29.93 ลิตร');
      expect(texts).toContain('แต้มสะสม');
      expect(texts).toContain('30 แต้ม');

      const quickItems = msg.quickReply?.items ?? [];
      expect(quickItems).toHaveLength(3);
      expect(quickItems.map((i) => i.action)).toEqual([
        { type: 'message', label: 'ยืนยันบันทึก', text: 'ยืนยันบันทึก' },
        { type: 'message', label: 'แก้ไขตัวเลข', text: 'แก้ไขตัวเลข' },
        { type: 'message', label: 'ยกเลิก', text: 'ยกเลิก' },
      ]);
    });

    it('shows visual missing indicators when OCR fields are missing', () => {
      const ocr: OcrRefillResult = {
        branch: null,
        amountBaht: null,
        pricePerLiter: 35.5,
        liters: null,
        points: null,
        confidence: 'LOW',
      };

      const msg = buildOcrConfirmMessage(ocr);
      assertValidFlexMessage(msg);

      const texts = collectTexts(msg.contents);
      expect(texts.some((t) => t.includes('ข้อมูลไม่ครบ'))).toBe(true);
      expect(texts.some((t) => t.includes('ไม่พบข้อมูล*'))).toBe(true);
      expect(texts.some((t) => t.includes('ไม่พบข้อมูล'))).toBe(true);

      const quickItems = msg.quickReply?.items ?? [];
      expect(quickItems).toHaveLength(3);
      expect(quickItems.map((i) => (i.action as messagingApi.MessageAction).label)).toEqual([
        'ยืนยันบันทึก',
        'แก้ไขตัวเลข',
        'ยกเลิก',
      ]);
    });
  });
});
