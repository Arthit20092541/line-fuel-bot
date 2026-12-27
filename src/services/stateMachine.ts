import type { messagingApi } from '@line/bot-sdk';
import type { DatabaseRepository } from '../db/repositories';
import {
  buildHistoryFlex,
  buildMainMenuFlex,
  buildOcrConfirmMessage,
  buildRefillReceiptFlex,
  buildTripSummaryFlex,
} from '../flex-messages';
import type {
  FuelCalculationResult,
  OcrRefillResult,
  RefillInput,
  Trip,
  User,
  Vehicle,
} from '../types';
import {
  calculateFuelMetrics,
  parseFuelInput,
  round2,
} from '../utils/fuelCalculator';

interface VehicleDraftData {
  name?: string;
  tankCapacityLiters?: number;
}

interface TripStartDraftData {
  vehicleId?: number;
  name?: string;
  startOdometer?: number;
}

interface RefillDraftData {
  tripId?: number;
  branch?: string | null;
  amountBaht?: number;
  pricePerLiter?: number;
  liters?: number;
  points?: number | null;
  source?: 'MANUAL' | 'OCR';
}

interface OcrDraftData {
  tripId?: number;
  ocr?: OcrRefillResult;
}

interface TripEndDraftData {
  tripId?: number;
  endOdometer?: number;
}

type QuickReplySpec = string | { label: string; text: string };

const SKIP_COMMANDS = new Set(['ข้าม', 'skip', '-']);
const CANCEL_COMMANDS = new Set(['ยกเลิก', 'cancel']);
const MENU_COMMANDS = new Set([
  'เมนู',
  'เมนูหลัก',
  'menu',
  'หน้าหลัก',
  'สวัสดี',
  'hi',
  'hello',
  'start',
]);

function buildQuickReply(items: QuickReplySpec[]): messagingApi.QuickReply {
  return {
    items: items.map((item) => {
      const label = typeof item === 'string' ? item : item.label;
      const text = typeof item === 'string' ? item : item.text;
      return {
        type: 'action',
        action: {
          type: 'message',
          label: label.slice(0, 20),
          text,
        },
      };
    }),
  };
}

function textMessage(
  text: string,
  quickReplies?: QuickReplySpec[]
): messagingApi.TextMessage {
  const msg: messagingApi.TextMessage = {
    type: 'text',
    text,
  };
  if (quickReplies && quickReplies.length > 0) {
    msg.quickReply = buildQuickReply(quickReplies);
  }
  return msg;
}

function withQuickReply<T extends messagingApi.Message>(
  message: T,
  quickReplies: QuickReplySpec[]
): T {
  return {
    ...message,
    quickReply: buildQuickReply(quickReplies),
  };
}

function parseStateData<T extends object>(raw: string | null): Partial<T> {
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<T>;
    }
  } catch {
    // Ignore malformed state JSON and recover safely
  }
  return {};
}

function parseNumberWithOptionalUnit(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) {
    return null;
  }
  const match = cleaned.match(
    /^(\d+(?:\.\d+)?)(?:\s*(?:บาท|บ\.|thb|ลิตร|ล\.|l|liters?|กม\.|km|ขีด|bars?|แต้ม|pts?|points?))?$/i
  );
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function parsePositiveNumber(raw: string): number | null {
  const value = parseNumberWithOptionalUnit(raw);
  return value !== null && value > 0 ? value : null;
}

function parseNonNegativeNumber(raw: string): number | null {
  const value = parseNumberWithOptionalUnit(raw);
  return value !== null && value >= 0 ? value : null;
}

function normalizeOcrNumbers(ocr: OcrRefillResult): OcrRefillResult {
  let amountBaht =
    ocr.amountBaht !== null && Number.isFinite(ocr.amountBaht) && ocr.amountBaht > 0
      ? ocr.amountBaht
      : null;
  let pricePerLiter =
    ocr.pricePerLiter !== null &&
    Number.isFinite(ocr.pricePerLiter) &&
    ocr.pricePerLiter > 0
      ? ocr.pricePerLiter
      : null;
  let liters =
    ocr.liters !== null && Number.isFinite(ocr.liters) && ocr.liters > 0
      ? ocr.liters
      : null;

  if (amountBaht !== null && pricePerLiter !== null && liters === null) {
    liters = Number((amountBaht / pricePerLiter).toFixed(4));
  } else if (amountBaht !== null && liters !== null && pricePerLiter === null) {
    pricePerLiter = round2(amountBaht / liters);
  } else if (pricePerLiter !== null && liters !== null && amountBaht === null) {
    amountBaht = round2(pricePerLiter * liters);
  }

  const points =
    ocr.points !== null && Number.isFinite(ocr.points) && ocr.points >= 0
      ? ocr.points
      : null;

  return {
    ...ocr,
    branch: ocr.branch ? ocr.branch.trim() || null : null,
    amountBaht,
    pricePerLiter,
    liters,
    points,
  };
}

function buildFuelQuickReplies(gaugeBars: number, includeSixTenths = false): string[] {
  const highBar = Math.max(1, Math.round(gaugeBars * 0.8));
  const midBar = Math.max(1, Math.round(gaugeBars * 0.5));
  const items = ['เต็มถัง', `${highBar}/${gaugeBars} ขีด`];
  if (includeSixTenths) {
    const sixBar = Math.max(1, Math.round(gaugeBars * 0.6));
    if (sixBar !== highBar && sixBar !== midBar) {
      items.push(`${sixBar}/${gaugeBars} ขีด`);
    }
  }
  items.push(`${midBar}/${gaugeBars} ขีด`, 'ยกเลิก');
  return items;
}

export class ConversationStateMachine {
  constructor(private readonly repo: DatabaseRepository) {}

  handleTextInput(
    lineUserId: string,
    text: string,
    displayName?: string | null
  ): messagingApi.Message[] {
    const user = this.repo.getOrCreateUser(lineUserId, displayName);
    const trimmed = text.trim();
    const lower = trimmed.toLowerCase();

    // Global cancel from any wizard state
    if (CANCEL_COMMANDS.has(lower)) {
      if (user.state !== 'IDLE') {
        this.repo.updateUserState(user.id, 'IDLE', null);
        return [
          textMessage(
            'ยกเลิกรายการที่กำลังดำเนินการเรียบร้อยแล้วครับ',
            ['เมนูหลัก', 'เริ่มทริป', 'เติมน้ำมัน']
          ),
        ];
      }
      return [
        textMessage(
          'ไม่มีรายการที่กำลังดำเนินการอยู่ครับ หากต้องการยกเลิกทริปที่กำลังเดินทาง พิมพ์ "ยกเลิกทริป"',
          ['เมนูหลัก', 'ยกเลิกทริป']
        ),
      ];
    }

    // Global menu escape so users can never get stuck in a wizard
    if (MENU_COMMANDS.has(lower)) {
      if (user.state !== 'IDLE') {
        this.repo.updateUserState(user.id, 'IDLE', null);
      }
      return [this.buildMainMenuMessage(user)];
    }

    // Dispatch based on current conversation state
    switch (user.state) {
      case 'IDLE':
        return this.handleIdleCommand(user, trimmed, lower);
      case 'VEHICLE_SETUP_NAME':
        return this.handleVehicleSetupName(user, trimmed);
      case 'VEHICLE_SETUP_TANK':
        return this.handleVehicleSetupTank(user, trimmed);
      case 'VEHICLE_SETUP_BARS':
        return this.handleVehicleSetupBars(user, trimmed);
      case 'TRIP_START_NAME':
        return this.handleTripStartName(user, trimmed);
      case 'TRIP_START_ODOMETER':
        return this.handleTripStartOdometer(user, trimmed);
      case 'TRIP_START_FUEL':
        return this.handleTripStartFuel(user, trimmed);
      case 'REFILL_BRANCH':
        return this.handleRefillBranch(user, trimmed, lower);
      case 'REFILL_AMOUNT':
        return this.handleRefillAmount(user, trimmed);
      case 'REFILL_PRICE_PER_LITER':
        return this.handleRefillPricePerLiter(user, trimmed);
      case 'REFILL_LITERS':
        return this.handleRefillLiters(user, trimmed);
      case 'REFILL_POINTS':
        return this.handleRefillPoints(user, trimmed, lower);
      case 'REFILL_CONFIRM_OCR':
        return this.handleRefillConfirmOcr(user, trimmed, lower);
      case 'REFILL_EDIT_OCR':
        return this.handleRefillEditOcr(user, trimmed);
      case 'TRIP_END_ODOMETER':
        return this.handleTripEndOdometer(user, trimmed);
      case 'TRIP_END_FUEL':
        return this.handleTripEndFuel(user, trimmed);
      default:
        this.repo.updateUserState(user.id, 'IDLE', null);
        return [this.buildMainMenuMessage(user)];
    }
  }

  handlePostback(
    lineUserId: string,
    data: string,
    displayName?: string | null
  ): messagingApi.Message[] {
    const trimmed = data.trim();
    if (!trimmed) {
      return this.handleTextInput(lineUserId, 'เมนู', displayName);
    }

    // Support query-string style payloads like "action=start_trip"
    if (trimmed.includes('=')) {
      const params = new URLSearchParams(trimmed);
      const action = (params.get('action') ?? '').toLowerCase();
      const actionMap: Record<string, string> = {
        menu: 'เมนู',
        main_menu: 'เมนู',
        setup_vehicle: 'ตั้งค่ารถ',
        vehicle_setup: 'ตั้งค่ารถ',
        start_trip: 'เริ่มทริป',
        refill: 'เติมน้ำมัน',
        add_refill: 'เติมน้ำมัน',
        end_trip: 'จบทริป',
        history: 'ประวัติ',
        cancel: 'ยกเลิก',
        cancel_trip: 'ยกเลิกทริป',
        ocr_confirm: 'ยืนยันบันทึก',
        ocr_edit: 'แก้ไขตัวเลข',
        ocr_cancel: 'ยกเลิก',
      };
      const mapped = actionMap[action] ?? params.get('text') ?? 'เมนู';
      return this.handleTextInput(lineUserId, mapped, displayName);
    }

    return this.handleTextInput(lineUserId, trimmed, displayName);
  }

  handleOcrDraft(
    lineUserId: string,
    ocr: OcrRefillResult,
    displayName?: string | null
  ): messagingApi.Message[] {
    const user = this.repo.getOrCreateUser(lineUserId, displayName);
    const activeTrip = this.repo.getActiveTrip(user.id);

    if (!activeTrip) {
      return [
        textMessage(
          'ยังไม่มีทริปที่กำลังเดินทางอยู่ครับ กรุณาเริ่มทริปก่อนส่งรูปสลิปเติมน้ำมัน',
          ['เริ่มทริป', 'เมนูหลัก']
        ),
      ];
    }

    const normalized = normalizeOcrNumbers(ocr);
    this.repo.updateUserState(user.id, 'REFILL_CONFIRM_OCR', {
      tripId: activeTrip.id,
      ocr: normalized,
    });

    const confirmFlex = buildOcrConfirmMessage(normalized);
    return [
      withQuickReply(confirmFlex, ['ยืนยันบันทึก', 'แก้ไขตัวเลข', 'ยกเลิก']),
    ];
  }

  private buildMainMenuMessage(user: User): messagingApi.FlexMessage {
    const vehicle = this.repo.getDefaultVehicle(user.id);
    const activeTrip = this.repo.getActiveTrip(user.id);
    const refills = activeTrip ? this.repo.getRefillsByTripId(activeTrip.id) : [];
    const totalRefillBaht = round2(
      refills.reduce((sum, r) => sum + r.amountBaht, 0)
    );
    const totalRefillLiters = round2(
      refills.reduce((sum, r) => sum + r.liters, 0)
    );

    return buildMainMenuFlex({
      userName: user.displayName ?? undefined,
      vehicle,
      activeTrip,
      refillCount: refills.length,
      totalRefillBaht,
      totalRefillLiters,
    });
  }

  private handleIdleCommand(
    user: User,
    trimmed: string,
    lower: string
  ): messagingApi.Message[] {
    // Vehicle setup
    if (
      lower === 'ตั้งค่ารถ' ||
      lower === 'ตั้งค่ารถยนต์' ||
      lower === 'แก้ไขรถ' ||
      lower === 'setup'
    ) {
      return this.startVehicleSetup(user);
    }

    // Start trip
    if (
      lower === 'เริ่มทริป' ||
      lower === 'เริ่มทริปใหม่' ||
      lower === 'start trip'
    ) {
      return this.startTripWizard(user);
    }

    // Manual refill
    if (
      lower === 'เติมน้ำมัน' ||
      lower === 'เติมน้ำมันเพิ่ม' ||
      lower === 'เติมน้ำมันอีก' ||
      lower === 'บันทึกเติมน้ำมัน' ||
      lower === 'refill'
    ) {
      return this.startRefillWizard(user);
    }

    // End trip
    if (
      lower === 'จบทริป' ||
      lower === 'จบทริป & สรุปผล' ||
      lower === 'สรุปทริป' ||
      lower === 'end trip'
    ) {
      return this.startEndTripWizard(user);
    }

    // Trip history
    if (
      lower === 'ประวัติ' ||
      lower === 'ประวัติ 5 ทริปล่าสุด' ||
      lower === 'ดูประวัติ' ||
      lower === 'ดูประวัติ 5 ทริปล่าสุด' ||
      lower === 'history'
    ) {
      return this.showHistory(user);
    }

    // Cancel active trip explicitly
    if (lower === 'ยกเลิกทริป' || lower === 'cancel trip') {
      const activeTrip = this.repo.getActiveTrip(user.id);
      if (!activeTrip) {
        return [
          textMessage('ยังไม่มีทริปที่กำลังเดินทางอยู่ครับ', [
            'เริ่มทริป',
            'เมนูหลัก',
          ]),
        ];
      }
      this.repo.cancelTrip(activeTrip.id);
      return [
        textMessage(`ยกเลิกทริป "${activeTrip.name}" เรียบร้อยแล้วครับ`),
        this.buildMainMenuMessage(user),
      ];
    }

    // Unknown text in IDLE -> show gentle guide + Main Menu Flex
    return [
      textMessage(
        `ไม่เข้าใจคำสั่ง "${trimmed}" ครับ สามารถเลือกทำรายการจากเมนูด้านล่างได้เลย`
      ),
      this.buildMainMenuMessage(user),
    ];
  }

  // -------------------- Vehicle Setup Flow --------------------

  private startVehicleSetup(user: User): messagingApi.Message[] {
    const existing = this.repo.getDefaultVehicle(user.id);
    this.repo.updateUserState(user.id, 'VEHICLE_SETUP_NAME', {});
    const currentHint = existing
      ? `\n(รถปัจจุบัน: ${existing.name} | ถัง ${existing.tankCapacityLiters} ลิตร | ${existing.gaugeBars} ขีด)`
      : '';
    return [
      textMessage(
        `🚗 ตั้งค่ารถยนต์${currentHint}\nกรุณาพิมพ์ชื่อรถของคุณ (เช่น Honda City, Toyota Yaris)`,
        ['ยกเลิก']
      ),
    ];
  }

  private handleVehicleSetupName(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    if (!trimmed || trimmed.length > 100) {
      return [
        textMessage('กรุณาระบุชื่อรถให้ถูกต้อง (1-100 ตัวอักษร)', ['ยกเลิก']),
      ];
    }

    this.repo.updateUserState(user.id, 'VEHICLE_SETUP_TANK', { name: trimmed });
    return [
      textMessage(
        `ระบุความจุถังน้ำมันของรถ "${trimmed}" (ลิตร)\nเช่น 40 หรือ 45`,
        ['35', '40', '45', '50', 'ยกเลิก']
      ),
    ];
  }

  private handleVehicleSetupTank(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const tankCapacityLiters = parsePositiveNumber(trimmed);
    if (tankCapacityLiters === null || tankCapacityLiters > 500) {
      return [
        textMessage(
          'กรุณาระบุความจุถังน้ำมันเป็นตัวเลขที่ถูกต้อง (เช่น 40 หรือ 45 ลิตร)',
          ['35', '40', '45', '50', 'ยกเลิก']
        ),
      ];
    }

    const draft = parseStateData<VehicleDraftData>(user.stateData);
    this.repo.updateUserState(user.id, 'VEHICLE_SETUP_BARS', {
      ...draft,
      tankCapacityLiters,
    });
    return [
      textMessage(
        `ความจุถัง ${tankCapacityLiters} ลิตร\nกรุณาระบุจำนวนขีดเกจน้ำมันทั้งหมดของรถ (เช่น 8 หรือ 10 ขีด)`,
        ['8', '10', '12', 'ยกเลิก']
      ),
    ];
  }

  private handleVehicleSetupBars(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const parsed = parsePositiveNumber(trimmed);
    if (parsed === null || !Number.isInteger(parsed) || parsed > 100) {
      return [
        textMessage(
          'กรุณาระบุจำนวนขีดเกจเป็นจำนวนเต็มที่ถูกต้อง (เช่น 8 หรือ 10)',
          ['8', '10', '12', 'ยกเลิก']
        ),
      ];
    }

    const draft = parseStateData<VehicleDraftData>(user.stateData);
    if (!draft.name || !draft.tankCapacityLiters) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage(
          'ข้อมูลการตั้งค่ารถไม่ครบถ้วน กรุณาเริ่มตั้งค่ารถใหม่อีกครั้งครับ',
          ['ตั้งค่ารถ', 'เมนูหลัก']
        ),
      ];
    }

    const vehicle = this.repo.upsertDefaultVehicle(user.id, {
      name: draft.name,
      tankCapacityLiters: draft.tankCapacityLiters,
      gaugeBars: parsed,
    });
    this.repo.updateUserState(user.id, 'IDLE', null);

    return [
      textMessage(
        `✅ บันทึกข้อมูลรถเรียบร้อยแล้ว!\nรถ: ${vehicle.name}\nความจุถัง: ${vehicle.tankCapacityLiters} ลิตร (${vehicle.gaugeBars} ขีด)`
      ),
      this.buildMainMenuMessage(user),
    ];
  }

  // -------------------- Start Trip Flow --------------------

  private startTripWizard(user: User): messagingApi.Message[] {
    const vehicle = this.repo.getDefaultVehicle(user.id);
    if (!vehicle) {
      return [
        textMessage(
          'ยังไม่ได้ตั้งค่ารถยนต์ครับ กรุณาตั้งค่ารถ (ชื่อรถ ความจุถัง และจำนวนขีดเกจ) ก่อนเริ่มทริป',
          ['ตั้งค่ารถ', 'เมนูหลัก']
        ),
      ];
    }

    const activeTrip = this.repo.getActiveTrip(user.id);
    if (activeTrip) {
      const refills = this.repo.getRefillsByTripId(activeTrip.id);
      return [
        textMessage(
          `คุณมีทริปที่กำลังเดินทางอยู่แล้วครับ\n📍 ทริป: ${activeTrip.name}\n🔢 ไมล์เริ่มต้น: ${activeTrip.startOdometer.toLocaleString()} กม.\n⛽ น้ำมันเริ่มต้น: ${activeTrip.startFuelLiters} ลิตร (เติมแล้ว ${refills.length} ครั้ง)\n\nกรุณาเติมน้ำมันต่อ จบทริป หรือยกเลิกทริปเดิมก่อนเริ่มทริปใหม่ครับ`,
          ['เติมน้ำมัน', 'จบทริป', 'ยกเลิกทริป', 'เมนูหลัก']
        ),
      ];
    }

    this.repo.updateUserState(user.id, 'TRIP_START_NAME', {
      vehicleId: vehicle.id,
    });
    return [
      textMessage(
        `🧭 เริ่มทริปใหม่ (${vehicle.name})\nกรุณาตั้งชื่อทริปของคุณ (เช่น ทริปเชียงใหม่, ขับไปทำงาน)`,
        ['ทริปเดินทาง', 'ขับในเมือง', 'ยกเลิก']
      ),
    ];
  }

  private handleTripStartName(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    if (!trimmed || trimmed.length > 100) {
      return [
        textMessage('กรุณาตั้งชื่อทริปให้ถูกต้อง (1-100 ตัวอักษร)', ['ยกเลิก']),
      ];
    }

    const draft = parseStateData<TripStartDraftData>(user.stateData);
    this.repo.updateUserState(user.id, 'TRIP_START_ODOMETER', {
      ...draft,
      name: trimmed,
    });
    return [
      textMessage(
        `ทริป: "${trimmed}"\nกรุณาระบุเลขไมล์เริ่มต้น (กม.) เช่น 143240`,
        ['ยกเลิก']
      ),
    ];
  }

  private handleTripStartOdometer(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const startOdometer = parseNonNegativeNumber(trimmed);
    if (startOdometer === null) {
      return [
        textMessage(
          'กรุณาระบุเลขไมล์เริ่มต้นเป็นตัวเลขที่ถูกต้อง (เช่น 143240)',
          ['ยกเลิก']
        ),
      ];
    }

    const draft = parseStateData<TripStartDraftData>(user.stateData);
    const vehicle =
      (draft.vehicleId ? this.repo.getVehicleById(draft.vehicleId) : null) ??
      this.repo.getDefaultVehicle(user.id);

    if (!vehicle) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage('ไม่พบข้อมูลรถยนต์ กรุณาตั้งค่ารถก่อนครับ', ['ตั้งค่ารถ']),
      ];
    }

    this.repo.updateUserState(user.id, 'TRIP_START_FUEL', {
      ...draft,
      vehicleId: vehicle.id,
      startOdometer,
    });

    const quickReplies = buildFuelQuickReplies(vehicle.gaugeBars, false);
    return [
      textMessage(
        `เลขไมล์เริ่มต้น: ${startOdometer.toLocaleString()} กม.\nกรุณาระบุระดับน้ำมันเริ่มต้น (ความจุถัง ${vehicle.tankCapacityLiters} ลิตร / ${vehicle.gaugeBars} ขีด)\nรองรับ: เต็มถัง, 8/${vehicle.gaugeBars} ขีด, 6 ขีด หรือ 30 ลิตร`,
        quickReplies
      ),
    ];
  }

  private handleTripStartFuel(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const draft = parseStateData<TripStartDraftData>(user.stateData);
    const vehicle =
      (draft.vehicleId ? this.repo.getVehicleById(draft.vehicleId) : null) ??
      this.repo.getDefaultVehicle(user.id);

    if (!vehicle || !draft.name || draft.startOdometer === undefined) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage(
          'ข้อมูลเริ่มทริปไม่ครบถ้วน กรุณาเริ่มทริปใหม่อีกครั้งครับ',
          ['เริ่มทริป', 'เมนูหลัก']
        ),
      ];
    }

    const startFuelLiters = parseFuelInput(
      trimmed,
      vehicle.tankCapacityLiters,
      vehicle.gaugeBars,
      'liters'
    );
    if (startFuelLiters === null) {
      return [
        textMessage(
          `ไม่สามารถแปลงระดับน้ำมัน "${trimmed}" ได้ครับ\nกรุณาระบุใหม่ เช่น เต็มถัง, 8/${vehicle.gaugeBars} ขีด, 6 ขีด หรือ 30 ลิตร (ไม่เกิน ${vehicle.tankCapacityLiters} ลิตร)`,
          buildFuelQuickReplies(vehicle.gaugeBars, false)
        ),
      ];
    }

    const trip = this.repo.createTrip(user.id, vehicle.id, {
      name: draft.name,
      startOdometer: draft.startOdometer,
      startFuelLiters,
    });
    this.repo.updateUserState(user.id, 'IDLE', null);

    return [
      textMessage(
        `🚀 เริ่มทริป "${trip.name}" เรียบร้อยแล้ว!\n🔢 ไมล์เริ่มต้น: ${trip.startOdometer.toLocaleString()} กม.\n⛽ น้ำมันเริ่มต้น: ${trip.startFuelLiters} ลิตร\n\nระหว่างทางสามารถพิมพ์ "เติมน้ำมัน" หรือส่งรูปสลิป / แคปหน้าจอ Max Me มาได้เลยครับ`
      ),
      this.buildMainMenuMessage(user),
    ];
  }

  // -------------------- Manual Refill Flow --------------------

  private startRefillWizard(user: User): messagingApi.Message[] {
    const activeTrip = this.repo.getActiveTrip(user.id);
    if (!activeTrip) {
      return [
        textMessage(
          'ยังไม่มีทริปที่กำลังเดินทางอยู่ครับ กรุณาเริ่มทริปก่อนบันทึกการเติมน้ำมัน',
          ['เริ่มทริป', 'เมนูหลัก']
        ),
      ];
    }

    this.repo.updateUserState(user.id, 'REFILL_BRANCH', {
      tripId: activeTrip.id,
      source: 'MANUAL',
    });
    return [
      textMessage(
        `⛽ บันทึกการเติมน้ำมัน (ทริป: ${activeTrip.name})\nระบุชื่อปั๊ม / สาขา (หรือกด "ข้าม")\n💡 เคล็ดลับ: ส่งรูปสลิปหรือแคปหน้าจอ Max Me ให้บอทอ่านให้อัตโนมัติได้เลย`,
        ['ข้าม', 'ยกเลิก']
      ),
    ];
  }

  private handleRefillBranch(
    user: User,
    trimmed: string,
    lower: string
  ): messagingApi.Message[] {
    const draft = parseStateData<RefillDraftData>(user.stateData);
    const branch = SKIP_COMMANDS.has(lower) ? null : trimmed;

    this.repo.updateUserState(user.id, 'REFILL_AMOUNT', {
      ...draft,
      branch,
    });
    return [
      textMessage(
        `${branch ? `สาขา: ${branch}\n` : ''}กรุณาระบุยอดเงินที่เติม (บาท)\nเช่น 650 หรือ 900`,
        ['500', '650', '900', '1000', 'ยกเลิก']
      ),
    ];
  }

  private handleRefillAmount(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const amountBaht = parsePositiveNumber(trimmed);
    if (amountBaht === null) {
      return [
        textMessage(
          'กรุณาระบุยอดเงินเป็นตัวเลขที่มากกว่า 0 (เช่น 650 หรือ 900)',
          ['500', '650', '900', '1000', 'ยกเลิก']
        ),
      ];
    }

    const draft = parseStateData<RefillDraftData>(user.stateData);
    this.repo.updateUserState(user.id, 'REFILL_PRICE_PER_LITER', {
      ...draft,
      amountBaht,
    });
    return [
      textMessage(
        `ยอดเงิน: ${amountBaht.toLocaleString()} บาท\nกรุณาระบุราคาน้ำมันต่อลิตร (บาท/ลิตร) เช่น 30.07`,
        ['ยกเลิก']
      ),
    ];
  }

  private handleRefillPricePerLiter(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const pricePerLiter = parsePositiveNumber(trimmed);
    if (pricePerLiter === null) {
      return [
        textMessage(
          'กรุณาระบุราคาน้ำมันต่อลิตรเป็นตัวเลขที่มากกว่า 0 (เช่น 30.07)',
          ['ยกเลิก']
        ),
      ];
    }

    const draft = parseStateData<RefillDraftData>(user.stateData);
    if (!draft.amountBaht) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage(
          'ข้อมูลการเติมน้ำมันไม่ครบถ้วน กรุณาเริ่มบันทึกใหม่อีกครั้งครับ',
          ['เติมน้ำมัน', 'เมนูหลัก']
        ),
      ];
    }

    const computedLiters = draft.amountBaht / pricePerLiter;
    this.repo.updateUserState(user.id, 'REFILL_POINTS', {
      ...draft,
      pricePerLiter,
      liters: computedLiters,
    });
    return [
      textMessage(
        `ราคา: ${pricePerLiter.toFixed(2)} บาท/ลิตร (คำนวณได้ ${round2(computedLiters).toFixed(2)} ลิตร)\nกรุณาระบุแต้มสะสมที่ได้รับ (เช่น Max Card / Blue Card) หรือกด "ข้าม"`,
        ['ข้าม', 'ยกเลิก']
      ),
    ];
  }

  private handleRefillLiters(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const liters = parsePositiveNumber(trimmed);
    if (liters === null) {
      return [
        textMessage('กรุณาระบุจำนวนลิตรเป็นตัวเลขที่มากกว่า 0 (เช่น 21.62)', [
          'ยกเลิก',
        ]),
      ];
    }

    const draft = parseStateData<RefillDraftData>(user.stateData);
    const pricePerLiter =
      draft.pricePerLiter ??
      (draft.amountBaht ? round2(draft.amountBaht / liters) : undefined);

    this.repo.updateUserState(user.id, 'REFILL_POINTS', {
      ...draft,
      liters,
      pricePerLiter,
    });
    return [
      textMessage(
        `จำนวนลิตร: ${round2(liters).toFixed(2)} ลิตร\nกรุณาระบุแต้มสะสมที่ได้รับ หรือกด "ข้าม"`,
        ['ข้าม', 'ยกเลิก']
      ),
    ];
  }

  private handleRefillPoints(
    user: User,
    trimmed: string,
    lower: string
  ): messagingApi.Message[] {
    let points: number | null;
    if (SKIP_COMMANDS.has(lower)) {
      points = null;
    } else {
      const parsed = parseNonNegativeNumber(trimmed);
      if (parsed === null) {
        return [
          textMessage(
            'กรุณาระบุแต้มสะสมเป็นตัวเลข (เช่น 20) หรือกด "ข้าม"',
            ['ข้าม', 'ยกเลิก']
          ),
        ];
      }
      points = parsed;
    }

    const draft = parseStateData<RefillDraftData>(user.stateData);
    const activeTrip = this.repo.getActiveTrip(user.id);
    if (
      !activeTrip ||
      !draft.amountBaht ||
      !draft.pricePerLiter
    ) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage(
          'ไม่พบทริปที่กำลังเดินทางหรือข้อมูลการเติมน้ำมันไม่ครบถ้วนครับ',
          ['เมนูหลัก']
        ),
      ];
    }

    return this.saveRefillAndBuildReceipt(user, activeTrip, {
      branch: draft.branch ?? null,
      amountBaht: draft.amountBaht,
      pricePerLiter: draft.pricePerLiter,
      liters: draft.liters,
      points,
      source: draft.source ?? 'MANUAL',
    });
  }

  // -------------------- OCR Confirm & Edit Flow --------------------

  private handleRefillConfirmOcr(
    user: User,
    trimmed: string,
    lower: string
  ): messagingApi.Message[] {
    const draft = parseStateData<OcrDraftData>(user.stateData);
    const activeTrip = this.repo.getActiveTrip(user.id);

    if (!activeTrip || !draft.ocr) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage(
          'ไม่พบข้อมูลสลิปที่รอการยืนยันหรือไม่มีทริปที่กำลังเดินทางอยู่ครับ',
          ['เมนูหลัก']
        ),
      ];
    }

    if (
      lower === 'ยืนยันบันทึก' ||
      lower === 'ยืนยัน' ||
      lower === 'บันทึก' ||
      lower === 'confirm'
    ) {
      const normalized = normalizeOcrNumbers(draft.ocr);
      const hasValidAmount =
        normalized.amountBaht !== null && normalized.amountBaht > 0;
      const hasValidPrice =
        normalized.pricePerLiter !== null && normalized.pricePerLiter > 0;
      const hasValidLiters =
        normalized.liters !== null && normalized.liters > 0;

      if (!hasValidAmount || (!hasValidPrice && !hasValidLiters)) {
        this.repo.updateUserState(user.id, 'REFILL_EDIT_OCR', {
          tripId: activeTrip.id,
          ocr: normalized,
        });
        return [
          textMessage(
            'ข้อมูลตัวเลขจากภาพยังไม่ครบถ้วน (ต้องมียอดเงินและราคาต่อลิตร)\nกรุณาพิมพ์ตัวเลขที่ถูกต้องในรูปแบบ:\nยอดเงิน ราคา/ลิตร [แต้ม]\nเช่น 650 30.07 หรือ 650 30.07 20',
            ['กรอกใหม่ทีละขั้น', 'ยกเลิก']
          ),
        ];
      }

      const amountBaht = normalized.amountBaht!;
      const pricePerLiter =
        normalized.pricePerLiter ?? round2(amountBaht / normalized.liters!);
      const liters =
        normalized.liters ?? amountBaht / pricePerLiter;

      return this.saveRefillAndBuildReceipt(user, activeTrip, {
        branch: normalized.branch,
        amountBaht,
        pricePerLiter,
        liters,
        points: normalized.points,
        source: 'OCR',
      });
    }

    if (
      lower === 'แก้ไขตัวเลข' ||
      lower === 'แก้ไข' ||
      lower === 'edit'
    ) {
      this.repo.updateUserState(user.id, 'REFILL_EDIT_OCR', {
        tripId: activeTrip.id,
        ocr: draft.ocr,
      });
      const current = draft.ocr;
      return [
        textMessage(
          `✏️ แก้ไขข้อมูลการเติมน้ำมัน\nค่าปัจจุบัน: ยอด ${current.amountBaht ?? '-'} บ. | ราคา ${current.pricePerLiter ?? '-'} บ./ลิตร | แต้ม ${current.points ?? '-'} | สาขา ${current.branch ?? '-'}\n\nพิมพ์ตัวเลขที่ถูกต้องในบรรทัดเดียว:\nยอดเงิน ราคา/ลิตร [แต้ม] [ชื่อสาขา]\nเช่น:\n• 650 30.07\n• 650 30.07 20\n• 650 30.07 20 ปตท.บางนา`,
          ['กรอกใหม่ทีละขั้น', 'ยกเลิก']
        ),
      ];
    }

    return [
      textMessage(
        `กรุณาเลือก "ยืนยันบันทึก", "แก้ไขตัวเลข" หรือ "ยกเลิก" สำหรับข้อมูลสลิปครับ (ได้รับ: "${trimmed}")`,
        ['ยืนยันบันทึก', 'แก้ไขตัวเลข', 'ยกเลิก']
      ),
    ];
  }

  private handleRefillEditOcr(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const activeTrip = this.repo.getActiveTrip(user.id);
    if (!activeTrip) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage('ไม่พบทริปที่กำลังเดินทางอยู่ครับ', ['เริ่มทริป', 'เมนูหลัก']),
      ];
    }

    if (trimmed === 'กรอกใหม่ทีละขั้น') {
      this.repo.updateUserState(user.id, 'REFILL_BRANCH', {
        tripId: activeTrip.id,
        source: 'OCR',
      });
      return [
        textMessage(
          `⛽ กรอกข้อมูลการเติมน้ำมันทีละขั้น (ทริป: ${activeTrip.name})\nระบุชื่อปั๊ม / สาขา (หรือกด "ข้าม")`,
          ['ข้าม', 'ยกเลิก']
        ),
      ];
    }

    const draft = parseStateData<OcrDraftData>(user.stateData);
    const existingOcr: OcrRefillResult = draft.ocr ?? {
      branch: null,
      amountBaht: null,
      pricePerLiter: null,
      liters: null,
      points: null,
    };

    // Parse "amount pricePerLiter [points] [branch...]" (space or comma separated)
    // Strip thousands commas inside numbers (e.g. "1,250" or "1,000.50") first
    const tokens = trimmed
      .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
      .replace(/,/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 0);

    if (tokens.length < 2) {
      return [
        textMessage(
          'รูปแบบไม่ถูกต้องครับ กรุณาพิมพ์อย่างน้อย ยอดเงิน และ ราคา/ลิตร\nเช่น 650 30.07 หรือ 650 30.07 20',
          ['กรอกใหม่ทีละขั้น', 'ยกเลิก']
        ),
      ];
    }

    const amountBaht = parsePositiveNumber(tokens[0]);
    const pricePerLiter = parsePositiveNumber(tokens[1]);
    if (amountBaht === null || pricePerLiter === null) {
      return [
        textMessage(
          'ยอดเงินและราคาต่อลิตรต้องเป็นตัวเลขที่มากกว่า 0 ครับ\nเช่น 650 30.07 หรือ 650 30.07 20',
          ['กรอกใหม่ทีละขั้น', 'ยกเลิก']
        ),
      ];
    }

    let points: number | null = existingOcr.points;
    let branch: string | null = existingOcr.branch;

    if (tokens.length >= 3) {
      const thirdAsNum = parseNonNegativeNumber(tokens[2]);
      if (thirdAsNum !== null) {
        points = thirdAsNum;
        if (tokens.length >= 4) {
          branch = tokens.slice(3).join(' ');
        }
      } else {
        // User omitted points and typed branch name directly
        branch = tokens.slice(2).join(' ');
      }
    }

    const updatedOcr = normalizeOcrNumbers({
      ...existingOcr,
      branch,
      amountBaht,
      pricePerLiter,
      liters: Number((amountBaht / pricePerLiter).toFixed(4)),
      points,
    });

    this.repo.updateUserState(user.id, 'REFILL_CONFIRM_OCR', {
      tripId: activeTrip.id,
      ocr: updatedOcr,
    });

    const confirmFlex = buildOcrConfirmMessage(updatedOcr);
    return [
      withQuickReply(confirmFlex, ['ยืนยันบันทึก', 'แก้ไขตัวเลข', 'ยกเลิก']),
    ];
  }

  private saveRefillAndBuildReceipt(
    user: User,
    activeTrip: Trip,
    input: RefillInput
  ): messagingApi.Message[] {
    const latestRefill = this.repo.addRefill(activeTrip.id, input);
    this.repo.updateUserState(user.id, 'IDLE', null);

    const refills = this.repo.getRefillsByTripId(activeTrip.id);
    const cumulativeRefillCount = refills.length;
    const cumulativeLiters = round2(
      refills.reduce((sum, r) => sum + r.liters, 0)
    );
    const cumulativeBaht = round2(
      refills.reduce((sum, r) => sum + r.amountBaht, 0)
    );
    const cumulativePoints = refills.reduce(
      (sum, r) => sum + (r.points ?? 0),
      0
    );

    const receiptFlex = buildRefillReceiptFlex({
      tripName: activeTrip.name,
      refillIndex: cumulativeRefillCount,
      latestRefill,
      cumulativeRefillCount,
      cumulativeLiters,
      cumulativeBaht,
      cumulativePoints,
    });

    return [
      withQuickReply(receiptFlex, ['เติมน้ำมันอีก', 'จบทริป', 'เมนูหลัก']),
    ];
  }

  // -------------------- End Trip Flow --------------------

  private startEndTripWizard(user: User): messagingApi.Message[] {
    const activeTrip = this.repo.getActiveTrip(user.id);
    if (!activeTrip) {
      return [
        textMessage('ยังไม่มีทริปที่กำลังเดินทางอยู่ครับ', [
          'เริ่มทริป',
          'เมนูหลัก',
        ]),
      ];
    }

    this.repo.updateUserState(user.id, 'TRIP_END_ODOMETER', {
      tripId: activeTrip.id,
    });
    return [
      textMessage(
        `🏁 จบทริป "${activeTrip.name}"\nเลขไมล์เริ่มต้น: ${activeTrip.startOdometer.toLocaleString()} กม.\nกรุณาระบุเลขไมล์ตอนจบทริป (กม.)`,
        ['ยกเลิก']
      ),
    ];
  }

  private handleTripEndOdometer(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const activeTrip = this.repo.getActiveTrip(user.id);
    if (!activeTrip) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage('ไม่พบทริปที่กำลังเดินทางอยู่ครับ', ['เมนูหลัก']),
      ];
    }

    const endOdometer = parsePositiveNumber(trimmed);
    if (endOdometer === null || endOdometer <= activeTrip.startOdometer) {
      return [
        textMessage(
          `เลขไมล์ตอนจบต้องเป็นตัวเลขที่มากกว่าเลขไมล์เริ่มต้น (${activeTrip.startOdometer.toLocaleString()} กม.) กรุณาระบุใหม่อีกครั้งครับ`,
          ['ยกเลิก']
        ),
      ];
    }

    const vehicle =
      this.repo.getVehicleById(activeTrip.vehicleId) ??
      this.repo.getDefaultVehicle(user.id);
    if (!vehicle) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage('ไม่พบข้อมูลรถยนต์ของทริปนี้ครับ', ['ตั้งค่ารถ', 'เมนูหลัก']),
      ];
    }

    this.repo.updateUserState(user.id, 'TRIP_END_FUEL', {
      tripId: activeTrip.id,
      endOdometer,
    });

    const distance = round2(endOdometer - activeTrip.startOdometer);
    return [
      textMessage(
        `ระยะทางรวม: ${distance.toLocaleString()} กม.\nกรุณาระบุน้ำมันที่เหลือตอนจบทริป (ความจุถัง ${vehicle.tankCapacityLiters} ลิตร / ${vehicle.gaugeBars} ขีด)\nรองรับ: 6/${vehicle.gaugeBars}, 6 ขีด, 24 ลิตร หรือ เต็มถัง`,
        buildFuelQuickReplies(vehicle.gaugeBars, true)
      ),
    ];
  }

  private handleTripEndFuel(
    user: User,
    trimmed: string
  ): messagingApi.Message[] {
    const activeTrip = this.repo.getActiveTrip(user.id);
    const draft = parseStateData<TripEndDraftData>(user.stateData);

    if (!activeTrip || draft.endOdometer === undefined) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage(
          'ข้อมูลจบทริปไม่ครบถ้วน กรุณาเริ่มขั้นตอนจบทริปใหม่อีกครั้งครับ',
          ['จบทริป', 'เมนูหลัก']
        ),
      ];
    }

    const vehicle =
      this.repo.getVehicleById(activeTrip.vehicleId) ??
      this.repo.getDefaultVehicle(user.id);
    if (!vehicle) {
      this.repo.updateUserState(user.id, 'IDLE', null);
      return [
        textMessage('ไม่พบข้อมูลรถยนต์ของทริปนี้ครับ', ['ตั้งค่ารถ', 'เมนูหลัก']),
      ];
    }

    const endFuelLiters = parseFuelInput(
      trimmed,
      vehicle.tankCapacityLiters,
      vehicle.gaugeBars,
      'liters'
    );
    if (endFuelLiters === null) {
      return [
        textMessage(
          `ไม่สามารถแปลงระดับน้ำมัน "${trimmed}" ได้ครับ\nกรุณาระบุใหม่ เช่น 6/${vehicle.gaugeBars}, 6 ขีด, 24 ลิตร หรือ เต็มถัง`,
          buildFuelQuickReplies(vehicle.gaugeBars, true)
        ),
      ];
    }

    const refills = this.repo.getRefillsByTripId(activeTrip.id);
    let calculation: FuelCalculationResult;
    try {
      calculation = calculateFuelMetrics({
        startOdometer: activeTrip.startOdometer,
        endOdometer: draft.endOdometer,
        startFuelLiters: activeTrip.startFuelLiters,
        endFuelLiters,
        refills,
      });
    } catch {
      return [
        textMessage(
          'ระดับน้ำมันที่เหลือตอนจบมากกว่าหรือเท่ากับน้ำมันที่มีทั้งหมดในทริปครับ กรุณาตรวจสอบและระบุระดับน้ำมันที่เหลือใหม่อีกครั้ง',
          buildFuelQuickReplies(vehicle.gaugeBars, true)
        ),
      ];
    }

    const completedTrip = this.repo.completeTrip(activeTrip.id, {
      endOdometer: draft.endOdometer,
      endFuelLiters,
    });
    this.repo.updateUserState(user.id, 'IDLE', null);

    const summaryFlex = buildTripSummaryFlex({
      trip: completedTrip,
      vehicle,
      refills,
      calculation,
    });

    return [
      withQuickReply(summaryFlex, [
        'เริ่มทริปใหม่',
        'ประวัติ 5 ทริปล่าสุด',
        'เมนูหลัก',
      ]),
    ];
  }

  // -------------------- History Flow --------------------

  private showHistory(user: User): messagingApi.Message[] {
    const recent = this.repo.getRecentCompletedTrips(user.id, 5);
    if (recent.length === 0) {
      return [
        textMessage(
          'ยังไม่มีประวัติทริปที่จบแล้วครับ กด "เริ่มทริป" เพื่อบันทึกทริปแรกของคุณได้เลย!',
          ['เริ่มทริป', 'เมนูหลัก']
        ),
      ];
    }

    const items: Array<{
      trip: Trip;
      vehicle: Vehicle;
      calculation: FuelCalculationResult;
    }> = [];

    for (const entry of recent) {
      if (
        entry.trip.endOdometer === null ||
        entry.trip.endFuelLiters === null
      ) {
        continue;
      }
      try {
        const calculation = calculateFuelMetrics({
          startOdometer: entry.trip.startOdometer,
          endOdometer: entry.trip.endOdometer,
          startFuelLiters: entry.trip.startFuelLiters,
          endFuelLiters: entry.trip.endFuelLiters,
          refills: entry.refills,
        });
        items.push({
          trip: entry.trip,
          vehicle: entry.vehicle,
          calculation,
        });
      } catch {
        // Skip corrupted historical entries safely
      }
    }

    if (items.length === 0) {
      return [
        textMessage('ยังไม่มีประวัติทริปที่คำนวณได้ครับ', [
          'เริ่มทริป',
          'เมนูหลัก',
        ]),
      ];
    }

    const historyFlex = buildHistoryFlex(items);
    return [withQuickReply(historyFlex, ['เริ่มทริป', 'เมนูหลัก'])];
  }
}
