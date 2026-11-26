/**
 * HazelFrame — simple sales example (pandas-style)
 *
 * Question: Which five stores collected the most in completed SEK sales?
 *
 * Pandas equivalent:
 *
 *   df = pd.DataFrame(sales)
 *   top = (
 *     df[(df.status == "completed") & (df.currency == "SEK")]
 *       .groupby("storeId", as_index=False)["amountOre"].sum()
 *       .rename(columns={"amountOre": "grossSalesOre"})
 *       .sort_values(["grossSalesOre", "storeId"], ascending=[False, True])
 *       .head(5)
 *   )
 */

import { frame, sum } from '@hazeljs/frame';

const sales = [
  { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 4500n },
  { storeId: 'MAL', status: 'completed', currency: 'SEK', amountOre: 2300n },
  { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 1500n },
  { storeId: 'GOT', status: 'completed', currency: 'SEK', amountOre: 8000n },
  { storeId: 'MAL', status: 'pending', currency: 'SEK', amountOre: 9000n }, // ignored
  { storeId: 'UPP', status: 'completed', currency: 'EUR', amountOre: 5000n }, // ignored
];

async function main() {
  const topStores = await frame(sales)
    .filter('status', 'eq', 'completed')
    .filter('currency', 'eq', 'SEK')
    .groupBy('storeId')
    .aggregate({ grossSalesOre: sum('amountOre') })
    .sortBy('grossSalesOre', 'desc')
    .thenBy('storeId', 'asc')
    .limit(5)
    .toRows();

  console.log(topStores);
  // [
  //   { storeId: 'GOT', grossSalesOre: 8000n },
  //   { storeId: 'STH', grossSalesOre: 6000n },
  //   { storeId: 'MAL', grossSalesOre: 2300n },
  // ]
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
