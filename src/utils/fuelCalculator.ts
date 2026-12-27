import type { FuelCalculationInput, FuelCalculationResult } from '../types';

/**
 * Rounds a number to 2 decimal places using standard half-up rounding,
 * normalizing -0 to 0.
 */
export function round2(n: number): number {
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Converts fuel gauge bars to liters based on total gauge bars and tank capacity.
 */
export function barsToLiters(
  bars: number,
  gaugeBars: number,
  tankCapacityLiters: number
): number {
  if (!Number.isFinite(gaugeBars) || gaugeBars <= 0) {
    throw new Error('Gauge bars must be a positive number');
  }
  if (!Number.isFinite(tankCapacityLiters) || tankCapacityLiters <= 0) {
    throw new Error('Tank capacity must be a positive number');
  }
  if (!Number.isFinite(bars) || bars < 0 || bars > gaugeBars) {
    throw new Error(`Bars must be between 0 and ${gaugeBars}`);
  }
  return round2((bars / gaugeBars) * tankCapacityLiters);
}

/**
 * Parses a Thai/English fuel level input string into liters.
 *
 * Supported formats:
 * - Full / Empty keywords: "เต็มถัง", "เต็ม", "full", "full tank", "100%", "หมดถัง", "empty", "0%"
 * - Percentage: "50%", "80%"
 * - Fraction (bars): "6/10", "6/10 ขีด", "6/10 bars"
 * - Explicit bars: "6 ขีด", "6 bars", "6 bar"
 * - Explicit liters: "24 ลิตร", "24L", "24 l", "24.5 liters", "24 ล."
 * - Bare number: interpreted according to `defaultUnit` ('liters' by default, or 'bars')
 *
 * Returns `null` if the input cannot be parsed or is outside valid tank/gauge bounds.
 */
export function parseFuelInput(
  raw: string,
  tankCapacityLiters: number,
  gaugeBars: number,
  defaultUnit: 'bars' | 'liters' = 'liters'
): number | null {
  if (
    !Number.isFinite(tankCapacityLiters) ||
    tankCapacityLiters <= 0 ||
    !Number.isFinite(gaugeBars) ||
    gaugeBars <= 0
  ) {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const lower = trimmed.toLowerCase();

  if (
    lower === 'เต็มถัง' ||
    lower === 'เต็ม' ||
    lower === 'full' ||
    lower === 'full tank'
  ) {
    return round2(tankCapacityLiters);
  }

  if (lower === 'หมดถัง' || lower === 'empty') {
    return 0;
  }

  // Percentage format: e.g. "50%", "75.5 %"
  const pctMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*%$/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return null;
    }
    return round2((pct / 100) * tankCapacityLiters);
  }

  // Fraction format: e.g. "6/10", "6/10 ขีด", "6 / 10 bars"
  const fractionMatch = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*(?:ขีด|bars?|b)?$/i
  );
  if (fractionMatch) {
    const numerator = Number(fractionMatch[1]);
    const denominator = Number(fractionMatch[2]);
    if (
      !Number.isFinite(numerator) ||
      !Number.isFinite(denominator) ||
      denominator <= 0 ||
      numerator < 0 ||
      numerator > denominator
    ) {
      return null;
    }
    return round2((numerator / denominator) * tankCapacityLiters);
  }

  // Explicit bars format: e.g. "6 ขีด", "6ขีด", "6 bars", "6 bar"
  const barsMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:ขีด|bars?)$/i);
  if (barsMatch) {
    const bars = Number(barsMatch[1]);
    if (!Number.isFinite(bars) || bars < 0 || bars > gaugeBars) {
      return null;
    }
    return barsToLiters(bars, gaugeBars, tankCapacityLiters);
  }

  // Explicit liters format: e.g. "24 ลิตร", "24L", "24 l", "24.5 liters", "24 ล."
  const litersMatch = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(?:ลิตร|ล\.|liters?|litres?|l)$/i
  );
  if (litersMatch) {
    const liters = Number(litersMatch[1]);
    if (!Number.isFinite(liters) || liters < 0 || liters > tankCapacityLiters) {
      return null;
    }
    return round2(liters);
  }

  // Bare number format: interpreted using defaultUnit
  const bareMatch = trimmed.match(/^(\d+(?:\.\d+)?)$/);
  if (bareMatch) {
    const value = Number(bareMatch[1]);
    if (!Number.isFinite(value) || value < 0) {
      return null;
    }
    if (defaultUnit === 'bars') {
      if (value > gaugeBars) {
        return null;
      }
      return barsToLiters(value, gaugeBars, tankCapacityLiters);
    }
    if (value > tankCapacityLiters) {
      return null;
    }
    return round2(value);
  }

  return null;
}

/**
 * Calculates comprehensive trip fuel efficiency and cost metrics.
 *
 * Formulas:
 * - totalDistanceKm = endOdometer - startOdometer
 * - totalAvailableFuelLiters = startFuelLiters + totalRefillLiters
 * - actualFuelUsedLiters = totalAvailableFuelLiters - endFuelLiters
 * - averageFuelPricePerLiter = totalRefillLiters > 0 ? totalRefillCostBaht / totalRefillLiters : 0
 * - actualFuelCostBaht = actualFuelUsedLiters * averageFuelPricePerLiter
 * - fuelEfficiencyKmPerLiter = totalDistanceKm / actualFuelUsedLiters
 * - costPerKmBaht = actualFuelCostBaht / totalDistanceKm
 */
export function calculateFuelMetrics(
  input: FuelCalculationInput
): FuelCalculationResult {
  const { startOdometer, endOdometer, startFuelLiters, endFuelLiters, refills } =
    input;

  if (!Number.isFinite(startOdometer) || !Number.isFinite(endOdometer)) {
    throw new Error('Odometer readings must be valid numbers');
  }
  if (startOdometer < 0 || endOdometer < 0) {
    throw new Error('Odometer readings cannot be negative');
  }
  const totalDistanceKm = endOdometer - startOdometer;
  if (totalDistanceKm <= 0) {
    throw new Error('End odometer must be greater than start odometer');
  }

  if (
    !Number.isFinite(startFuelLiters) ||
    !Number.isFinite(endFuelLiters) ||
    startFuelLiters < 0 ||
    endFuelLiters < 0
  ) {
    throw new Error('Start and end fuel liters must be non-negative numbers');
  }

  let totalRefillLiters = 0;
  let totalRefillCostBaht = 0;

  for (const refill of refills) {
    if (!Number.isFinite(refill.amountBaht) || refill.amountBaht < 0) {
      throw new Error('Refill amount must be a non-negative number');
    }

    let liters: number;
    if (refill.liters !== undefined) {
      if (!Number.isFinite(refill.liters) || refill.liters <= 0) {
        throw new Error('Refill liters must be greater than zero');
      }
      liters = refill.liters;
    } else {
      if (!Number.isFinite(refill.pricePerLiter) || refill.pricePerLiter <= 0) {
        throw new Error('Refill pricePerLiter must be greater than zero');
      }
      liters = refill.amountBaht / refill.pricePerLiter;
    }

    totalRefillLiters += liters;
    totalRefillCostBaht += refill.amountBaht;
  }

  const totalAvailableFuelLiters = startFuelLiters + totalRefillLiters;
  const actualFuelUsedLiters = totalAvailableFuelLiters - endFuelLiters;

  if (actualFuelUsedLiters <= 0) {
    throw new Error('Actual fuel used must be greater than zero');
  }

  const averageFuelPricePerLiter =
    totalRefillLiters > 0 ? totalRefillCostBaht / totalRefillLiters : 0;
  const actualFuelCostBaht = actualFuelUsedLiters * averageFuelPricePerLiter;
  const fuelEfficiencyKmPerLiter = totalDistanceKm / actualFuelUsedLiters;
  const costPerKmBaht = actualFuelCostBaht / totalDistanceKm;

  return {
    totalDistanceKm: round2(totalDistanceKm),
    totalRefillLiters: round2(totalRefillLiters),
    totalRefillCostBaht: round2(totalRefillCostBaht),
    totalAvailableFuelLiters: round2(totalAvailableFuelLiters),
    actualFuelUsedLiters: round2(actualFuelUsedLiters),
    averageFuelPricePerLiter: round2(averageFuelPricePerLiter),
    actualFuelCostBaht: round2(actualFuelCostBaht),
    fuelEfficiencyKmPerLiter: round2(fuelEfficiencyKmPerLiter),
    costPerKmBaht: round2(costPerKmBaht),
  };
}
