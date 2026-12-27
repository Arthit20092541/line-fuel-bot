export type ConversationState =
  | 'IDLE'
  | 'VEHICLE_SETUP_NAME'
  | 'VEHICLE_SETUP_TANK'
  | 'VEHICLE_SETUP_BARS'
  | 'TRIP_START_NAME'
  | 'TRIP_START_ODOMETER'
  | 'TRIP_START_FUEL'
  | 'REFILL_BRANCH'
  | 'REFILL_AMOUNT'
  | 'REFILL_PRICE_PER_LITER'
  | 'REFILL_LITERS'
  | 'REFILL_POINTS'
  | 'REFILL_CONFIRM_OCR'
  | 'REFILL_EDIT_OCR'
  | 'TRIP_END_ODOMETER'
  | 'TRIP_END_FUEL';

export interface User {
  id: number;
  lineUserId: string;
  displayName: string | null;
  state: ConversationState;
  stateData: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Vehicle {
  id: number;
  userId: number;
  name: string;
  tankCapacityLiters: number;
  gaugeBars: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TripStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface Trip {
  id: number;
  userId: number;
  vehicleId: number;
  name: string;
  status: TripStatus;
  startOdometer: number;
  endOdometer: number | null;
  startFuelLiters: number;
  endFuelLiters: number | null;
  startedAt: string;
  endedAt: string | null;
}

export interface Refill {
  id: number;
  tripId: number;
  branch: string | null;
  amountBaht: number;
  pricePerLiter: number;
  liters: number;
  points: number | null;
  source: 'MANUAL' | 'OCR';
  createdAt: string;
}

export interface RefillInput {
  branch?: string | null;
  amountBaht: number;
  pricePerLiter: number;
  liters?: number;
  points?: number | null;
  source?: 'MANUAL' | 'OCR';
}

export interface FuelCalculationInput {
  startOdometer: number;
  endOdometer: number;
  startFuelLiters: number;
  endFuelLiters: number;
  refills: Array<{
    amountBaht: number;
    pricePerLiter: number;
    liters?: number;
  }>;
}

export interface FuelCalculationResult {
  totalDistanceKm: number;
  totalRefillLiters: number;
  totalRefillCostBaht: number;
  totalAvailableFuelLiters: number;
  actualFuelUsedLiters: number;
  averageFuelPricePerLiter: number;
  actualFuelCostBaht: number;
  fuelEfficiencyKmPerLiter: number;
  costPerKmBaht: number;
}

export interface OcrRefillResult {
  branch: string | null;
  amountBaht: number | null;
  pricePerLiter: number | null;
  liters: number | null;
  points: number | null;
  rawText?: string;
  confidence?: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface MainMenuFlexData {
  userName?: string;
  vehicle: Vehicle | null;
  activeTrip: Trip | null;
  refillCount: number;
  totalRefillBaht: number;
  totalRefillLiters: number;
}

export interface RefillReceiptFlexData {
  tripName: string;
  refillIndex: number;
  latestRefill: Refill;
  cumulativeRefillCount: number;
  cumulativeLiters: number;
  cumulativeBaht: number;
  cumulativePoints: number;
}

export interface TripSummaryFlexData {
  trip: Trip;
  vehicle: Vehicle;
  refills: Refill[];
  calculation: FuelCalculationResult;
}
