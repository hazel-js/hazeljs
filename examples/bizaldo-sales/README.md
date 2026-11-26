# Bizaldo sales example

Top stores by completed SEK sales — the same idea as a short pandas snippet.

## Run

```bash
# from monorepo root (once)
npm run build --workspace=@hazeljs/frame

cd examples/bizaldo-sales
npm install
npm start
```

## The example

```ts
import { frame, sum } from '@hazeljs/frame';

const topStores = await frame(sales)
  .filter('status', 'eq', 'completed')
  .filter('currency', 'eq', 'SEK')
  .groupBy('storeId')
  .aggregate({ grossSalesOre: sum('amountOre') })
  .sortBy('grossSalesOre', 'desc')
  .thenBy('storeId', 'asc')
  .limit(5)
  .toRows();
```

Same steps in pandas:

```python
top = (
  df[(df.status == "completed") & (df.currency == "SEK")]
    .groupby("storeId", as_index=False)["amountOre"].sum()
    .rename(columns={"amountOre": "grossSalesOre"})
    .sort_values(["grossSalesOre", "storeId"], ascending=[False, True])
    .head(5)
)
```

Full runnable file: [`src/example.ts`](src/example.ts).

## Optional: agent tool (offline)

Same query via a registered HazelJS `@Tool` (no LLM key):

```bash
npm run agent
```

See [`src/agent-offline.ts`](src/agent-offline.ts).
