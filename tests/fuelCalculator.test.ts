import { describe, expect, it } from 'vitest';
import {
  barsToLiters,
  calculateFuelMetrics,
  parseFuelInput,
  round2,
} from '../src/utils/fuelCalculator';

describe('round2', () => {
  it('rounds numbers to 2 decimal places cleanly', () => {
    expect(round2(25.04945)).toBe(25.05);
    expect(round2(67.54639)).toBe(67.55);
    expect(round2(1.200425)).toBe(1.2);
    expect(round2(-0)).toBe(0);
    expect(Object.is(round2(-0.0001), -0)).toBe(false);
  });
});

describe('barsToLiters', () => {
  it('converts 6/10 bars on a 40L tank to 24L', () => {
    expect(barsToLiters(6, 10, 40)).toBe(24);
  });

  it('converts full and empty gauge bars accurately', () => {
    expect(barsToLiters(10, 10, 40)).toBe(40);
    expect(barsToLiters(0, 10, 40)).toBe(0);
    expect(barsToLiters(5, 8, 50)).toBe(31.25);
  });

  it('throws on invalid bar or tank values', () => {
    expect(() => barsToLiters(-1, 10, 40)).toThrow();
    expect(() => barsToLiters(11, 10, 40)).toThrow();
    expect(() => barsToLiters(5, 0, 40)).toThrow();
    expect(() => barsToLiters(5, 10, 0)).toThrow();
  });
});

describe('parseFuelInput', () => {
  const tank = 40;
  const bars = 10;

  it('parses full tank keywords in Thai and English', () => {
    expect(parseFuelInput('เต็มถัง', tank, bars)).toBe(40);
    expect(parseFuelInput('เต็ม', tank, bars)).toBe(40);
    expect(parseFuelInput('full', tank, bars)).toBe(40);
    expect(parseFuelInput('FULL TANK', tank, bars)).toBe(40);
    expect(parseFuelInput('100%', tank, bars)).toBe(40);
  });

  it('parses empty keywords and percentages', () => {
    expect(parseFuelInput('หมดถัง', tank, bars)).toBe(0);
    expect(parseFuelInput('empty', tank, bars)).toBe(0);
    expect(parseFuelInput('50%', tank, bars)).toBe(20);
    expect(parseFuelInput('75%', tank, bars)).toBe(30);
  });

  it('parses fraction bar formats like 6/10 and 6/10 ขีด', () => {
    expect(parseFuelInput('6/10', tank, bars)).toBe(24);
    expect(parseFuelInput('6/10 ขีด', tank, bars)).toBe(24);
    expect(parseFuelInput('8 / 10 bars', tank, bars)).toBe(32);
    expect(parseFuelInput('4/8', tank, bars)).toBe(20);
  });

  it('parses explicit bar inputs like 6 ขีด and 6 bars', () => {
    expect(parseFuelInput('6 ขีด', tank, bars)).toBe(24);
    expect(parseFuelInput('6ขีด', tank, bars)).toBe(24);
    expect(parseFuelInput('5 bars', tank, bars)).toBe(20);
    expect(parseFuelInput('2.5 ขีด', tank, bars)).toBe(10);
  });

  it('parses explicit liter inputs', () => {
    expect(parseFuelInput('24 ลิตร', tank, bars)).toBe(24);
    expect(parseFuelInput('24L', tank, bars)).toBe(24);
    expect(parseFuelInput('24 l', tank, bars)).toBe(24);
    expect(parseFuelInput('18.5 liters', tank, bars)).toBe(18.5);
    expect(parseFuelInput('15 ล.', tank, bars)).toBe(15);
  });

  it('handles bare numbers according to defaultUnit', () => {
    expect(parseFuelInput('24', tank, bars)).toBe(24);
    expect(parseFuelInput('24', tank, bars, 'liters')).toBe(24);
    expect(parseFuelInput('6', tank, bars, 'bars')).toBe(24);
    expect(parseFuelInput('11', tank, bars, 'bars')).toBeNull();
    expect(parseFuelInput('45', tank, bars, 'liters')).toBeNull();
  });

  it('returns null for invalid or out-of-range inputs', () => {
    expect(parseFuelInput('', tank, bars)).toBeNull();
    expect(parseFuelInput('abc', tank, bars)).toBeNull();
    expect(parseFuelInput('-5', tank, bars)).toBeNull();
    expect(parseFuelInput('12/10', tank, bars)).toBeNull();
    expect(parseFuelInput('12 ขีด', tank, bars)).toBeNull();
    expect(parseFuelInput('50 ลิตร', tank, bars)).toBeNull();
    expect(parseFuelInput('120%', tank, bars)).toBeNull();
  });
});

describe('calculateFuelMetrics', () => {
  it('computes the exact real-world trip case accurately', () => {
    // Tank 40L (10 bars), start full (40L), odometer 143240 -> 144932 (1692 km)
    // Refills: 650 THB @ 30.07 THB/L and 900 THB @ 30.07 THB/L
    // End trip: 6/10 bars = 24L
    const endFuelLiters = barsToLiters(6, 10, 40);
    expect(endFuelLiters).toBe(24);

    const result = calculateFuelMetrics({
      startOdometer: 143240,
      endOdometer: 144932,
      startFuelLiters: 40,
      endFuelLiters,
      refills: [
        { amountBaht: 650, pricePerLiter: 30.07 },
        { amountBaht: 900, pricePerLiter: 30.07 },
      ],
    });

    expect(result.totalDistanceKm).toBe(1692);
    expect(result.totalRefillCostBaht).toBe(1550);
    expect(result.totalRefillLiters).toBeCloseTo(51.55, 2);
    expect(result.totalAvailableFuelLiters).toBeCloseTo(91.55, 2);
    expect(result.actualFuelUsedLiters).toBeCloseTo(67.55, 2);
    expect(result.averageFuelPricePerLiter).toBeCloseTo(30.07, 2);
    expect(result.actualFuelCostBaht).toBeCloseTo(2031.12, 2);
    expect(result.fuelEfficiencyKmPerLiter).toBeCloseTo(25.05, 2);
    expect(result.costPerKmBaht).toBeCloseTo(1.2, 2);
  });

  it('handles trips with no mid-trip refills (only tank fuel used)', () => {
    const result = calculateFuelMetrics({
      startOdometer: 10000,
      endOdometer: 10300,
      startFuelLiters: 40,
      endFuelLiters: 20,
      refills: [],
    });

    expect(result.totalDistanceKm).toBe(300);
    expect(result.totalRefillLiters).toBe(0);
    expect(result.totalRefillCostBaht).toBe(0);
    expect(result.totalAvailableFuelLiters).toBe(40);
    expect(result.actualFuelUsedLiters).toBe(20);
    expect(result.averageFuelPricePerLiter).toBe(0);
    expect(result.actualFuelCostBaht).toBe(0);
    expect(result.fuelEfficiencyKmPerLiter).toBe(15);
    expect(result.costPerKmBaht).toBe(0);
  });

  it('uses explicit refill liters when provided', () => {
    const result = calculateFuelMetrics({
      startOdometer: 5000,
      endOdometer: 5500,
      startFuelLiters: 30,
      endFuelLiters: 20,
      refills: [{ amountBaht: 600, pricePerLiter: 30, liters: 20 }],
    });

    expect(result.totalDistanceKm).toBe(500);
    expect(result.actualFuelUsedLiters).toBe(30);
    expect(result.averageFuelPricePerLiter).toBe(30);
    expect(result.actualFuelCostBaht).toBe(900);
    expect(result.fuelEfficiencyKmPerLiter).toBeCloseTo(16.67, 2);
    expect(result.costPerKmBaht).toBe(1.8);
  });

  it('throws error when end odometer is not greater than start odometer', () => {
    expect(() =>
      calculateFuelMetrics({
        startOdometer: 10000,
        endOdometer: 10000,
        startFuelLiters: 40,
        endFuelLiters: 20,
        refills: [],
      })
    ).toThrow(/odometer/i);

    expect(() =>
      calculateFuelMetrics({
        startOdometer: 10500,
        endOdometer: 10000,
        startFuelLiters: 40,
        endFuelLiters: 20,
        refills: [],
      })
    ).toThrow(/odometer/i);
  });

  it('throws error when actual fuel used is zero or negative', () => {
    expect(() =>
      calculateFuelMetrics({
        startOdometer: 10000,
        endOdometer: 10200,
        startFuelLiters: 20,
        endFuelLiters: 25,
        refills: [],
      })
    ).toThrow(/fuel used/i);

    expect(() =>
      calculateFuelMetrics({
        startOdometer: 10000,
        endOdometer: 10200,
        startFuelLiters: 20,
        endFuelLiters: 20,
        refills: [],
      })
    ).toThrow(/fuel used/i);
  });

  it('throws error on invalid refill values', () => {
    expect(() =>
      calculateFuelMetrics({
        startOdometer: 10000,
        endOdometer: 10200,
        startFuelLiters: 40,
        endFuelLiters: 20,
        refills: [{ amountBaht: 500, pricePerLiter: 0 }],
      })
    ).toThrow(/pricePerLiter/i);

    expect(() =>
      calculateFuelMetrics({
        startOdometer: 10000,
        endOdometer: 10200,
        startFuelLiters: 40,
        endFuelLiters: 20,
        refills: [{ amountBaht: -100, pricePerLiter: 30 }],
      })
    ).toThrow(/amount/i);
  });
});
