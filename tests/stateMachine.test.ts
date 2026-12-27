import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initDatabase } from '../src/db/database';
import { DatabaseRepository } from '../src/db/repositories';
import { ConversationStateMachine } from '../src/services/stateMachine';

describe('ConversationStateMachine', () => {
  let db: Database.Database;
  let repo: DatabaseRepository;
  let sm: ConversationStateMachine;
  const userId = 'U_TEST_USER_001';

  beforeEach(() => {
    db = initDatabase(':memory:');
    repo = new DatabaseRepository(db);
    sm = new ConversationStateMachine(repo);
  });

  afterEach(() => {
    db.close();
  });

  function setupDefaultVehicle(name = 'Honda City', tank = '40', bars = '10') {
    sm.handleTextInput(userId, 'ตั้งค่ารถ', 'Somchai');
    sm.handleTextInput(userId, name);
    sm.handleTextInput(userId, tank);
    return sm.handleTextInput(userId, bars);
  }

  function startTrip(
    name = 'ทริปเชียงใหม่',
    odometer = '143240',
    fuel = 'เต็มถัง'
  ) {
    sm.handleTextInput(userId, 'เริ่มทริป');
    sm.handleTextInput(userId, name);
    sm.handleTextInput(userId, odometer);
    return sm.handleTextInput(userId, fuel);
  }

  it('returns Main Menu Flex for menu/greeting commands', () => {
    for (const cmd of ['เมนู', 'menu', 'สวัสดี']) {
      const msgs = sm.handleTextInput(userId, cmd, 'Somchai');
      expect(msgs).toHaveLength(1);
      expect(msgs[0].type).toBe('flex');
    }
  });

  it('completes vehicle setup wizard and persists default vehicle', () => {
    const step1 = sm.handleTextInput(userId, 'ตั้งค่ารถ', 'Somchai');
    expect(step1[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('VEHICLE_SETUP_NAME');

    const step2 = sm.handleTextInput(userId, 'Honda City Turbo');
    expect(step2[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('VEHICLE_SETUP_TANK');

    // Invalid tank value should stay in VEHICLE_SETUP_TANK
    const invalidTank = sm.handleTextInput(userId, 'abc');
    expect(invalidTank[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('VEHICLE_SETUP_TANK');

    const step3 = sm.handleTextInput(userId, '40');
    expect(step3[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('VEHICLE_SETUP_BARS');

    const done = sm.handleTextInput(userId, '10');
    expect(done).toHaveLength(2);
    expect(done[0].type).toBe('text');
    expect(done[1].type).toBe('flex');

    const user = repo.getUserByLineId(userId)!;
    expect(user.state).toBe('IDLE');
    const vehicle = repo.getDefaultVehicle(user.id);
    expect(vehicle).not.toBeNull();
    expect(vehicle?.name).toBe('Honda City Turbo');
    expect(vehicle?.tankCapacityLiters).toBe(40);
    expect(vehicle?.gaugeBars).toBe(10);
  });

  it('requires vehicle setup before starting a trip and rejects duplicate active trips', () => {
    const noVehicle = sm.handleTextInput(userId, 'เริ่มทริป');
    expect(noVehicle[0].type).toBe('text');
    if (noVehicle[0].type === 'text') {
      expect(noVehicle[0].text).toContain('ตั้งค่ารถ');
    }

    setupDefaultVehicle();
    const started = startTrip('ทริปเหนือ', '10000', 'เต็มถัง');
    expect(started[1].type).toBe('flex');

    const dup = sm.handleTextInput(userId, 'เริ่มทริป');
    expect(dup[0].type).toBe('text');
    if (dup[0].type === 'text') {
      expect(dup[0].text).toContain('ทริปเหนือ');
    }
  });

  it('runs the full real-world trip end-to-end (manual + OCR refills + end trip summary)', () => {
    setupDefaultVehicle('Honda City', '40', '10');
    startTrip('ทริปเชียงใหม่-กรุงเทพ', '143240', 'เต็มถัง');

    // Refill 1: manual (650 THB @ 30.07 THB/L)
    const r1Step1 = sm.handleTextInput(userId, 'เติมน้ำมัน');
    expect(r1Step1[0].type).toBe('text');
    sm.handleTextInput(userId, 'PT ปทุมธานี');
    sm.handleTextInput(userId, '650');
    sm.handleTextInput(userId, '30.07');
    const r1Done = sm.handleTextInput(userId, '15');

    expect(r1Done).toHaveLength(1);
    expect(r1Done[0].type).toBe('flex');
    const qrLabels =
      r1Done[0].quickReply?.items.map((item) =>
        item.action && 'label' in item.action ? item.action.label : ''
      ) ?? [];
    expect(qrLabels).toEqual(['เติมน้ำมันอีก', 'จบทริป', 'เมนูหลัก']);

    // Refill 2: via OCR draft (900 THB @ 30.07 THB/L)
    const ocrConfirm = sm.handleOcrDraft(userId, {
      branch: 'PT ตาก',
      amountBaht: 900,
      pricePerLiter: 30.07,
      liters: null,
      points: 20,
      confidence: 'HIGH',
    });
    expect(ocrConfirm).toHaveLength(1);
    expect(ocrConfirm[0].type).toBe('flex');
    const ocrQrLabels =
      ocrConfirm[0].quickReply?.items.map((item) =>
        item.action && 'label' in item.action ? item.action.label : ''
      ) ?? [];
    expect(ocrQrLabels).toEqual(['ยืนยันบันทึก', 'แก้ไขตัวเลข', 'ยกเลิก']);
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_CONFIRM_OCR');

    const r2Done = sm.handleTextInput(userId, 'ยืนยันบันทึก');
    expect(r2Done).toHaveLength(1);
    expect(r2Done[0].type).toBe('flex');

    const user = repo.getUserByLineId(userId)!;
    const activeTrip = repo.getActiveTrip(user.id)!;
    const refills = repo.getRefillsByTripId(activeTrip.id);
    expect(refills).toHaveLength(2);
    expect(refills[0].source).toBe('MANUAL');
    expect(refills[1].source).toBe('OCR');
    expect(refills[1].points).toBe(20);

    // End trip: 144932 km, 6/10 bars (= 24L)
    sm.handleTextInput(userId, 'จบทริป & สรุปผล');
    expect(repo.getUserByLineId(userId)?.state).toBe('TRIP_END_ODOMETER');

    // Reject odometer <= startOdometer
    const badOdo = sm.handleTextInput(userId, '143000');
    expect(badOdo[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('TRIP_END_ODOMETER');

    sm.handleTextInput(userId, '144932');
    expect(repo.getUserByLineId(userId)?.state).toBe('TRIP_END_FUEL');

    const summary = sm.handleTextInput(userId, '6/10');
    expect(summary).toHaveLength(1);
    expect(summary[0].type).toBe('flex');
    expect(repo.getUserByLineId(userId)?.state).toBe('IDLE');
    expect(repo.getActiveTrip(user.id)).toBeNull();

    // Verify Flex JSON contains the key real-world calculated metrics
    const summaryJson = JSON.stringify(summary[0]);
    expect(summaryJson).toContain('1,692');
    expect(summaryJson).toContain('25.05');
    expect(summaryJson).toContain('1.20');
    expect(summaryJson).toContain('67.55');
  });

  it('supports editing and cancelling OCR drafts', () => {
    setupDefaultVehicle();
    startTrip('ทริปพัทยา', '50000', 'เต็มถัง');

    // Test OCR edit flow
    sm.handleOcrDraft(userId, {
      branch: 'PTT ชลบุรี',
      amountBaht: 500,
      pricePerLiter: 35.0,
      liters: null,
      points: null,
      confidence: 'MEDIUM',
    });

    const editPrompt = sm.handleTextInput(userId, 'แก้ไขตัวเลข');
    expect(editPrompt[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_EDIT_OCR');

    const updatedPreview = sm.handleTextInput(
      userId,
      '650 32.50 18 ปตท.พัทยา'
    );
    expect(updatedPreview[0].type).toBe('flex');
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_CONFIRM_OCR');

    const saved = sm.handleTextInput(userId, 'ยืนยันบันทึก');
    expect(saved[0].type).toBe('flex');
    expect(repo.getUserByLineId(userId)?.state).toBe('IDLE');

    const user = repo.getUserByLineId(userId)!;
    const trip = repo.getActiveTrip(user.id)!;
    const refills = repo.getRefillsByTripId(trip.id);
    expect(refills).toHaveLength(1);
    expect(refills[0].amountBaht).toBe(650);
    expect(refills[0].pricePerLiter).toBe(32.5);
    expect(refills[0].liters).toBeCloseTo(20, 2);
    expect(refills[0].points).toBe(18);
    expect(refills[0].branch).toBe('ปตท.พัทยา');

    // Test OCR cancel flow
    sm.handleOcrDraft(userId, {
      branch: 'Shell',
      amountBaht: 800,
      pricePerLiter: 33,
      liters: null,
      points: null,
    });
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_CONFIRM_OCR');

    const cancelled = sm.handleTextInput(userId, 'ยกเลิก');
    expect(cancelled[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('IDLE');
    expect(repo.getRefillsByTripId(trip.id)).toHaveLength(1);
  });

  it('redirects OCR confirm to edit mode if required numbers are missing', () => {
    setupDefaultVehicle();
    startTrip('ทริปหัวหิน', '20000', 'เต็มถัง');

    sm.handleOcrDraft(userId, {
      branch: 'PTT',
      amountBaht: null,
      pricePerLiter: null,
      liters: null,
      points: null,
      confidence: 'LOW',
    });

    const reply = sm.handleTextInput(userId, 'ยืนยันบันทึก');
    expect(reply[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_EDIT_OCR');
  });

  it('parses thousands commas and comma-separated values properly in REFILL_EDIT_OCR', () => {
    setupDefaultVehicle();
    startTrip('ทริปภูเก็ต', '30000', 'เต็มถัง');

    // Case 1: thousands comma in currency amount ("1,250 30.07")
    sm.handleOcrDraft(userId, {
      branch: 'PT สุราษฎร์',
      amountBaht: 1200,
      pricePerLiter: 30,
      liters: null,
      points: null,
    });
    sm.handleTextInput(userId, 'แก้ไขตัวเลข');
    const preview1 = sm.handleTextInput(userId, '1,250 30.07');
    expect(preview1[0].type).toBe('flex');
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_CONFIRM_OCR');
    sm.handleTextInput(userId, 'ยืนยันบันทึก');

    // Case 2: thousands comma with zero group ("1,000 30.07 25")
    sm.handleOcrDraft(userId, {
      branch: 'PTT ชุมพร',
      amountBaht: 900,
      pricePerLiter: 30,
      liters: null,
      points: null,
    });
    sm.handleTextInput(userId, 'แก้ไขตัวเลข');
    const preview2 = sm.handleTextInput(userId, '1,000 30.07 25');
    expect(preview2[0].type).toBe('flex');
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_CONFIRM_OCR');
    sm.handleTextInput(userId, 'ยืนยันบันทึก');

    // Case 3: comma as token separator ("650, 30.07")
    sm.handleOcrDraft(userId, {
      branch: 'Bangchak',
      amountBaht: 500,
      pricePerLiter: 30,
      liters: null,
      points: null,
    });
    sm.handleTextInput(userId, 'แก้ไขตัวเลข');
    const preview3 = sm.handleTextInput(userId, '650, 30.07');
    expect(preview3[0].type).toBe('flex');
    expect(repo.getUserByLineId(userId)?.state).toBe('REFILL_CONFIRM_OCR');
    sm.handleTextInput(userId, 'ยืนยันบันทึก');

    const user = repo.getUserByLineId(userId)!;
    const trip = repo.getActiveTrip(user.id)!;
    const refills = repo.getRefillsByTripId(trip.id);
    expect(refills).toHaveLength(3);
    expect(refills[0].amountBaht).toBe(1250);
    expect(refills[0].pricePerLiter).toBe(30.07);
    expect(refills[0].liters).toBeCloseTo(1250 / 30.07, 2);
    expect(refills[1].amountBaht).toBe(1000);
    expect(refills[1].pricePerLiter).toBe(30.07);
    expect(refills[1].points).toBe(25);
    expect(refills[2].amountBaht).toBe(650);
    expect(refills[2].pricePerLiter).toBe(30.07);
  });

  it('rejects OCR draft when there is no active trip', () => {
    setupDefaultVehicle();
    const res = sm.handleOcrDraft(userId, {
      branch: 'PT',
      amountBaht: 500,
      pricePerLiter: 30,
      liters: null,
      points: null,
    });
    expect(res[0].type).toBe('text');
    if (res[0].type === 'text') {
      expect(res[0].text).toContain('เริ่มทริป');
    }
  });

  it('shows friendly empty message for history and up to 5 recent completed trips', () => {
    setupDefaultVehicle('Toyota Yaris', '40', '10');

    const emptyHistory = sm.handleTextInput(userId, 'ประวัติ');
    expect(emptyHistory[0].type).toBe('text');
    if (emptyHistory[0].type === 'text') {
      expect(emptyHistory[0].text).toContain('ยังไม่มีประวัติ');
    }

    // Complete 6 trips
    for (let i = 1; i <= 6; i++) {
      startTrip(`ทริปที่ ${i}`, String(i * 1000), 'เต็มถัง');
      sm.handleTextInput(userId, 'เติมน้ำมัน');
      sm.handleTextInput(userId, 'ข้าม');
      sm.handleTextInput(userId, '600');
      sm.handleTextInput(userId, '30');
      sm.handleTextInput(userId, 'ข้าม');
      sm.handleTextInput(userId, 'จบทริป');
      sm.handleTextInput(userId, String(i * 1000 + 300));
      sm.handleTextInput(userId, '5/10 ขีด');
    }

    const historyMsgs = sm.handleTextInput(userId, 'ดูประวัติ 5 ทริปล่าสุด');
    expect(historyMsgs).toHaveLength(1);
    expect(historyMsgs[0].type).toBe('flex');
    if (historyMsgs[0].type === 'flex') {
      expect(historyMsgs[0].contents.type).toBe('carousel');
      if (historyMsgs[0].contents.type === 'carousel') {
        expect(historyMsgs[0].contents.contents).toHaveLength(5);
      }
      const json = JSON.stringify(historyMsgs[0].contents);
      expect(json).toContain('ทริปที่ 6');
      expect(json).not.toContain('ทริปที่ 1');
    }
  });

  it('cancels wizard cleanly and cancels active trip explicitly via ยกเลิกทริป', () => {
    setupDefaultVehicle();

    // Cancel mid-wizard
    sm.handleTextInput(userId, 'เริ่มทริป');
    expect(repo.getUserByLineId(userId)?.state).toBe('TRIP_START_NAME');
    const cancelWizard = sm.handleTextInput(userId, 'ยกเลิก');
    expect(cancelWizard[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('IDLE');

    // Start and then explicitly cancel active trip
    startTrip('ทริปทดสอบยกเลิก', '1000', 'เต็มถัง');
    const user = repo.getUserByLineId(userId)!;
    expect(repo.getActiveTrip(user.id)).not.toBeNull();

    const cancelTrip = sm.handleTextInput(userId, 'ยกเลิกทริป');
    expect(cancelTrip[0].type).toBe('text');
    expect(repo.getActiveTrip(user.id)).toBeNull();
  });

  it('handles postback actions consistently with text commands', () => {
    setupDefaultVehicle();
    const pbStart = sm.handlePostback(userId, 'action=start_trip');
    expect(pbStart[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('TRIP_START_NAME');

    const pbCancel = sm.handlePostback(userId, 'action=cancel');
    expect(pbCancel[0].type).toBe('text');
    expect(repo.getUserByLineId(userId)?.state).toBe('IDLE');

    const pbMenu = sm.handlePostback(userId, 'action=menu');
    expect(pbMenu[0].type).toBe('flex');
  });
});
