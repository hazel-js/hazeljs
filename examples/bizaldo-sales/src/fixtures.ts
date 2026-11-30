import { previousStockholmWeek, stockholmLocalToUtc } from '@hazeljs/frame';

/** Fixed reference: Wednesday 2024-03-20 12:00 Europe/Stockholm. */
export const REFERENCE_INSTANT = stockholmLocalToUtc(2024, 3, 20, 12, 0, 0);

export const WEEK = previousStockholmWeek(REFERENCE_INSTANT);

/**
 * Fixture sales for:
 * “Which five stores collected the most in completed SEK sales last week?”
 *
 * Includes: tie, boundary sales, pending, non-SEK, other merchant.
 */
export type Sale = {
  merchantId: string;
  storeId: string;
  status: string;
  currency: string;
  amountOre: bigint;
  soldAt: Date;
};

export const SALES: Sale[] = [
  // Last week bounds: Mon 2024-03-11 00:00 → Mon 2024-03-18 00:00 Stockholm
  // Inclusive start
  {
    merchantId: 'bizaldo',
    storeId: 'STH',
    status: 'completed',
    currency: 'SEK',
    amountOre: 5000n,
    soldAt: WEEK.startUtc,
  },
  // Exclusive end — must NOT count
  {
    merchantId: 'bizaldo',
    storeId: 'STH',
    status: 'completed',
    currency: 'SEK',
    amountOre: 999999n,
    soldAt: WEEK.endUtc,
  },
  // One microsecond before end — counts
  {
    merchantId: 'bizaldo',
    storeId: 'MAL',
    status: 'completed',
    currency: 'SEK',
    amountOre: 4000n,
    soldAt: new Date(WEEK.endUtc.getTime() - 1),
  },
  // Tie for #1 with STH after more STH volume below
  {
    merchantId: 'bizaldo',
    storeId: 'GOT',
    status: 'completed',
    currency: 'SEK',
    amountOre: 8000n,
    soldAt: stockholmLocalToUtc(2024, 3, 12, 10, 0, 0),
  },
  {
    merchantId: 'bizaldo',
    storeId: 'STH',
    status: 'completed',
    currency: 'SEK',
    amountOre: 3000n,
    soldAt: stockholmLocalToUtc(2024, 3, 13, 15, 0, 0),
  },
  // Pending — excluded
  {
    merchantId: 'bizaldo',
    storeId: 'UPP',
    status: 'pending',
    currency: 'SEK',
    amountOre: 50000n,
    soldAt: stockholmLocalToUtc(2024, 3, 14, 9, 0, 0),
  },
  // Non-SEK — excluded
  {
    merchantId: 'bizaldo',
    storeId: 'CPH',
    status: 'completed',
    currency: 'DKK',
    amountOre: 50000n,
    soldAt: stockholmLocalToUtc(2024, 3, 14, 11, 0, 0),
  },
  // Other merchant — excluded by host scope
  {
    merchantId: 'other',
    storeId: 'XYZ',
    status: 'completed',
    currency: 'SEK',
    amountOre: 100000n,
    soldAt: stockholmLocalToUtc(2024, 3, 15, 12, 0, 0),
  },
  // Extra stores for top-five ranking
  {
    merchantId: 'bizaldo',
    storeId: 'VAX',
    status: 'completed',
    currency: 'SEK',
    amountOre: 2500n,
    soldAt: stockholmLocalToUtc(2024, 3, 16, 8, 0, 0),
  },
  {
    merchantId: 'bizaldo',
    storeId: 'ORE',
    status: 'completed',
    currency: 'SEK',
    amountOre: 1500n,
    soldAt: stockholmLocalToUtc(2024, 3, 16, 18, 0, 0),
  },
  {
    merchantId: 'bizaldo',
    storeId: 'LUL',
    status: 'completed',
    currency: 'SEK',
    amountOre: 1000n,
    soldAt: stockholmLocalToUtc(2024, 3, 17, 20, 0, 0),
  },
  // Tie with ORE at 1500 — thenBy storeId asc puts LUL after ORE... wait LUL is 1000.
  // Add tie at 1500:
  {
    merchantId: 'bizaldo',
    storeId: 'KAL',
    status: 'completed',
    currency: 'SEK',
    amountOre: 1500n,
    soldAt: stockholmLocalToUtc(2024, 3, 17, 12, 0, 0),
  },
];

/**
 * Expected top five for merchant bizaldo, completed SEK, last week:
 * GOT 8000, STH 8000 (tie → GOT then STH by storeId asc), MAL 4000, VAX 2500, KAL/ORE 1500 → KAL then ORE
 * Top 5: GOT, STH, MAL, VAX, KAL
 */
export const EXPECTED_TOP5 = [
  { storeId: 'GOT', grossSalesOre: 8000n },
  { storeId: 'STH', grossSalesOre: 8000n },
  { storeId: 'MAL', grossSalesOre: 4000n },
  { storeId: 'VAX', grossSalesOre: 2500n },
  { storeId: 'KAL', grossSalesOre: 1500n },
];
