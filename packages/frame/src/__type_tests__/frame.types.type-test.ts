/**
 * Compile-time type tests. Run via `npm run test:types`.
 * These files are excluded from the normal build.
 */
import { frame, sum } from '../frame';

type Expect<T extends true> = T;
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const sales = [{ storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 4500n }];

const selected = frame(sales).select('storeId', 'amountOre').head().tail(-2);

const readings = frame([{ value: 2, name: 'sample', exact: 1n }]);
void readings.summarizeNumericColumn('value');
// @ts-expect-error the summary requires a number column
void readings.summarizeNumericColumn('name');
// @ts-expect-error bigint is kept distinct from number
void readings.summarizeNumericColumn('exact');

const aggregated = frame(sales)
  .groupBy('storeId')
  .aggregate({ grossSalesOre: sum('amountOre') });

type AggRow = Awaited<ReturnType<typeof aggregated.toRows>>[number];
type _AggHasGross = Expect<'grossSalesOre' extends keyof AggRow ? true : false>;
type _AggHasStore = Expect<'storeId' extends keyof AggRow ? true : false>;
type _GrossStaysBigInt = Expect<Equal<AggRow['grossSalesOre'], bigint | null>>;

// @ts-expect-error bigint aggregates cannot be summarized as numbers
void aggregated.summarizeNumericColumn('grossSalesOre');

// @ts-expect-error unknown column
frame(sales).filter('nope', 'eq', 'x');

// @ts-expect-error incompatible comparison (string column vs number)
frame(sales).filter('status', 'eq', 1);

// @ts-expect-error select unknown column
frame(sales).select('missing');

// Typed select narrowing
type SelectedRow = Awaited<ReturnType<typeof selected.toRows>>[number];
type _OnlyTwoKeys = Expect<Equal<keyof SelectedRow, 'storeId' | 'amountOre'>>;

export type _TypeChecks = [_AggHasGross, _AggHasStore, _GrossStaysBigInt, _OnlyTwoKeys];
void sum;
