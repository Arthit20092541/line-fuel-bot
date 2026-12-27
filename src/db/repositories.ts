import type Database from 'better-sqlite3';
import type {
  ConversationState,
  Refill,
  RefillInput,
  Trip,
  TripStatus,
  User,
  Vehicle,
} from '../types';

interface UserRow {
  id: number;
  line_user_id: string;
  display_name: string | null;
  state: ConversationState;
  state_data: string | null;
  created_at: string;
  updated_at: string;
}

interface VehicleRow {
  id: number;
  user_id: number;
  name: string;
  tank_capacity_liters: number;
  gauge_bars: number;
  is_default: number;
  created_at: string;
  updated_at: string;
}

interface TripRow {
  id: number;
  user_id: number;
  vehicle_id: number;
  name: string;
  status: TripStatus;
  start_odometer: number;
  end_odometer: number | null;
  start_fuel_liters: number;
  end_fuel_liters: number | null;
  started_at: string;
  ended_at: string | null;
}

interface RefillRow {
  id: number;
  trip_id: number;
  branch: string | null;
  amount_baht: number;
  price_per_liter: number;
  liters: number;
  points: number | null;
  source: 'MANUAL' | 'OCR';
  created_at: string;
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    lineUserId: row.line_user_id,
    displayName: row.display_name,
    state: row.state,
    stateData: row.state_data,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapVehicle(row: VehicleRow): Vehicle {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    tankCapacityLiters: row.tank_capacity_liters,
    gaugeBars: row.gauge_bars,
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTrip(row: TripRow): Trip {
  return {
    id: row.id,
    userId: row.user_id,
    vehicleId: row.vehicle_id,
    name: row.name,
    status: row.status,
    startOdometer: row.start_odometer,
    endOdometer: row.end_odometer,
    startFuelLiters: row.start_fuel_liters,
    endFuelLiters: row.end_fuel_liters,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  };
}

function mapRefill(row: RefillRow): Refill {
  return {
    id: row.id,
    tripId: row.trip_id,
    branch: row.branch,
    amountBaht: row.amount_baht,
    pricePerLiter: row.price_per_liter,
    liters: row.liters,
    points: row.points,
    source: row.source,
    createdAt: row.created_at,
  };
}

export class DatabaseRepository {
  constructor(private readonly db: Database.Database) {}

  getOrCreateUser(lineUserId: string, displayName?: string | null): User {
    const existing = this.db
      .prepare('SELECT * FROM users WHERE line_user_id = ?')
      .get(lineUserId) as UserRow | undefined;

    if (existing) {
      if (displayName !== undefined && displayName !== null && displayName !== existing.display_name) {
        const now = new Date().toISOString();
        this.db
          .prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?')
          .run(displayName, now, existing.id);
        return mapUser({
          ...existing,
          display_name: displayName,
          updated_at: now,
        });
      }
      return mapUser(existing);
    }

    const now = new Date().toISOString();
    const info = this.db
      .prepare(
        `INSERT INTO users (line_user_id, display_name, state, state_data, created_at, updated_at)
         VALUES (?, ?, 'IDLE', NULL, ?, ?)`
      )
      .run(lineUserId, displayName ?? null, now, now);

    const created = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(info.lastInsertRowid) as UserRow;

    return mapUser(created);
  }

  getUserByLineId(lineUserId: string): User | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE line_user_id = ?')
      .get(lineUserId) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  updateUserState(
    userId: number,
    state: ConversationState,
    stateData?: Record<string, unknown> | null
  ): User {
    const now = new Date().toISOString();
    const serialized =
      stateData === undefined || stateData === null ? null : JSON.stringify(stateData);

    const result = this.db
      .prepare('UPDATE users SET state = ?, state_data = ?, updated_at = ? WHERE id = ?')
      .run(state, serialized, now, userId);

    if (result.changes === 0) {
      throw new Error(`User with id ${userId} not found`);
    }

    const updated = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as UserRow;

    return mapUser(updated);
  }

  upsertDefaultVehicle(
    userId: number,
    input: { name: string; tankCapacityLiters: number; gaugeBars: number }
  ): Vehicle {
    const upsertTx = this.db.transaction(() => {
      const now = new Date().toISOString();
      const existing = this.db
        .prepare('SELECT * FROM vehicles WHERE user_id = ? AND is_default = 1 ORDER BY id DESC LIMIT 1')
        .get(userId) as VehicleRow | undefined;

      if (existing) {
        this.db
          .prepare(
            `UPDATE vehicles
             SET name = ?, tank_capacity_liters = ?, gauge_bars = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(input.name, input.tankCapacityLiters, input.gaugeBars, now, existing.id);

        const updated = this.db
          .prepare('SELECT * FROM vehicles WHERE id = ?')
          .get(existing.id) as VehicleRow;
        return mapVehicle(updated);
      }

      const info = this.db
        .prepare(
          `INSERT INTO vehicles (user_id, name, tank_capacity_liters, gauge_bars, is_default, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        )
        .run(userId, input.name, input.tankCapacityLiters, input.gaugeBars, now, now);

      const created = this.db
        .prepare('SELECT * FROM vehicles WHERE id = ?')
        .get(info.lastInsertRowid) as VehicleRow;
      return mapVehicle(created);
    });

    return upsertTx();
  }

  getDefaultVehicle(userId: number): Vehicle | null {
    const row = this.db
      .prepare('SELECT * FROM vehicles WHERE user_id = ? AND is_default = 1 ORDER BY id DESC LIMIT 1')
      .get(userId) as VehicleRow | undefined;
    return row ? mapVehicle(row) : null;
  }

  getVehicleById(vehicleId: number): Vehicle | null {
    const row = this.db
      .prepare('SELECT * FROM vehicles WHERE id = ?')
      .get(vehicleId) as VehicleRow | undefined;
    return row ? mapVehicle(row) : null;
  }

  createTrip(
    userId: number,
    vehicleId: number,
    input: { name: string; startOdometer: number; startFuelLiters: number }
  ): Trip {
    const now = new Date().toISOString();
    const info = this.db
      .prepare(
        `INSERT INTO trips (user_id, vehicle_id, name, status, start_odometer, end_odometer, start_fuel_liters, end_fuel_liters, started_at, ended_at)
         VALUES (?, ?, ?, 'ACTIVE', ?, NULL, ?, NULL, ?, NULL)`
      )
      .run(userId, vehicleId, input.name, input.startOdometer, input.startFuelLiters, now);

    const created = this.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(info.lastInsertRowid) as TripRow;
    return mapTrip(created);
  }

  getActiveTrip(userId: number): Trip | null {
    const row = this.db
      .prepare("SELECT * FROM trips WHERE user_id = ? AND status = 'ACTIVE' ORDER BY id DESC LIMIT 1")
      .get(userId) as TripRow | undefined;
    return row ? mapTrip(row) : null;
  }

  completeTrip(
    tripId: number,
    input: { endOdometer: number; endFuelLiters: number }
  ): Trip {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `UPDATE trips
         SET status = 'COMPLETED', end_odometer = ?, end_fuel_liters = ?, ended_at = ?
         WHERE id = ?`
      )
      .run(input.endOdometer, input.endFuelLiters, now, tripId);

    if (result.changes === 0) {
      throw new Error(`Trip with id ${tripId} not found`);
    }

    const updated = this.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as TripRow;
    return mapTrip(updated);
  }

  cancelTrip(tripId: number): Trip {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `UPDATE trips
         SET status = 'CANCELLED', ended_at = ?
         WHERE id = ?`
      )
      .run(now, tripId);

    if (result.changes === 0) {
      throw new Error(`Trip with id ${tripId} not found`);
    }

    const updated = this.db
      .prepare('SELECT * FROM trips WHERE id = ?')
      .get(tripId) as TripRow;
    return mapTrip(updated);
  }

  getRecentCompletedTrips(
    userId: number,
    limit = 5
  ): Array<{ trip: Trip; vehicle: Vehicle; refills: Refill[] }> {
    const rows = this.db
      .prepare(
        `SELECT * FROM trips
         WHERE user_id = ? AND status = 'COMPLETED'
         ORDER BY ended_at DESC, id DESC
         LIMIT ?`
      )
      .all(userId, limit) as TripRow[];

    const results: Array<{ trip: Trip; vehicle: Vehicle; refills: Refill[] }> = [];
    for (const row of rows) {
      const trip = mapTrip(row);
      const vehicle = this.getVehicleById(trip.vehicleId);
      if (!vehicle) {
        continue;
      }
      const refills = this.getRefillsByTripId(trip.id);
      results.push({ trip, vehicle, refills });
    }
    return results;
  }

  addRefill(tripId: number, input: RefillInput): Refill {
    const now = new Date().toISOString();
    const liters =
      input.liters !== undefined
        ? input.liters
        : input.pricePerLiter > 0
          ? input.amountBaht / input.pricePerLiter
          : 0;
    const source = input.source ?? 'MANUAL';

    const info = this.db
      .prepare(
        `INSERT INTO refills (trip_id, branch, amount_baht, price_per_liter, liters, points, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tripId,
        input.branch ?? null,
        input.amountBaht,
        input.pricePerLiter,
        liters,
        input.points ?? null,
        source,
        now
      );

    const created = this.db
      .prepare('SELECT * FROM refills WHERE id = ?')
      .get(info.lastInsertRowid) as RefillRow;
    return mapRefill(created);
  }

  getRefillsByTripId(tripId: number): Refill[] {
    const rows = this.db
      .prepare('SELECT * FROM refills WHERE trip_id = ? ORDER BY id ASC')
      .all(tripId) as RefillRow[];
    return rows.map(mapRefill);
  }

  ping(): boolean {
    const row = this.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  }

  close(): void {
    if (this.db.open) {
      this.db.close();
    }
  }
}
