import { frame, sum, type FrameQuery } from '@hazeljs/frame';
import { WEEK, type Sale } from './fixtures';

/** Fluent API for the flagship Bizaldo question. */
export function buildTopStoresQuery(sales: Sale[]): FrameQuery {
  // Include merchant filter so the fluent path matches host-scoped tool execution.
  return frame(sales)
    .filter('merchantId', 'eq', 'bizaldo')
    .filter('status', 'eq', 'completed')
    .filter('currency', 'eq', 'SEK')
    .filter('soldAt', 'gte', WEEK.startUtc)
    .filter('soldAt', 'lt', WEEK.endUtc)
    .groupBy('storeId')
    .aggregate({ grossSalesOre: sum('amountOre') })
    .sortBy('grossSalesOre', 'desc')
    .thenBy('storeId', 'asc')
    .limit(5);
}
