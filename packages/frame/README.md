# @hazeljs/frame

Typed DataFrame library for HazelJS and Node.js. Query construction is synchronous; execution is asynchronous. The v1 engine is [DuckDB Neo](https://www.npmjs.com/package/@duckdb/node-api) (`@duckdb/node-api@2.0.1-r.1`).

Standalone: install and query without initializing HazelJS, Python, or Arquero.

## Install

```bash
npm install @hazeljs/frame
```

Requires **Node.js ≥ 20**. Native DuckDB bindings ship for darwin-arm64/x64, linux arm64/x64 (glibc/musl), and windows x64/arm64.

## First query

```ts
import { frame, sum } from '@hazeljs/frame';

const sales = [
  { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 4500n },
  { storeId: 'MAL', status: 'completed', currency: 'SEK', amountOre: 2300n },
  { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 1500n },
  { storeId: 'MAL', status: 'pending', currency: 'SEK', amountOre: 9000n },
];

const topStores = await frame(sales)
  .filter('status', 'eq', 'completed')
  .filter('currency', 'eq', 'SEK')
  .groupBy('storeId')
  .aggregate({ grossSalesOre: sum('amountOre') })
  .sortBy('grossSalesOre', 'desc')
  .thenBy('storeId', 'asc')
  .head()
  .toRows();

// [{ storeId: 'STH', grossSalesOre: 6000n }, { storeId: 'MAL', grossSalesOre: 2300n }]
```

Same idea as pandas `filter → groupby → sum → sort → head`.
Runnable walkthrough: [`examples/bizaldo-sales`](../../examples/bizaldo-sales).

## Select the first or last rows

```ts
import { frame } from '@hazeljs/frame';

const orders = frame([
  { id: 3, total: 50 },
  { id: 1, total: 10 },
  { id: 2, total: 20 },
]).sortBy('id');

const first = await orders.head(2).toRows(); // ids 1, 2
const last = await orders.tail(2).toRows(); // ids 2, 3
const skipFirst = await orders.tail(-1).toRows(); // ids 2, 3
const skipLast = await orders.head(-1).toRows(); // ids 1, 2
```

Both methods default to five rows. Zero returns an empty result. A negative
count drops that many rows from the opposite end. Slicing follows query call
order, and `tail()` keeps the order of the selected rows. Use `.sortBy()` and
`.thenBy()` with a tie-breaker for deterministic results after grouping or when
the order matters. A positive `tail()` and negative `head()` may scan the full
input to the slice in DuckDB.

## CSV and Parquet

CSV requires an explicit schema in v1:

```ts
import { fromCsv, sum } from '@hazeljs/frame';

const rows = await fromCsv('./sales.csv', {
  schema: {
    storeId: 'string',
    status: 'string',
    currency: 'string',
    amountOre: 'bigint',
  },
})
  .filter('status', 'eq', 'completed')
  .groupBy('storeId')
  .aggregate({ gross: sum('amountOre') })
  .toRows();
```

```ts
import { fromParquet, sum } from '@hazeljs/frame';

const rows = await fromParquet('./sales.parquet', {
  schema: {
    storeId: 'string',
    amountOre: 'bigint',
  },
})
  .groupBy('storeId')
  .aggregate({ gross: sum('amountOre') })
  .toRows();
```

File-backed queries let DuckDB scan the source; only the final result is materialized in JavaScript.

## Supported operations (v1)

| Op                                 | Notes                                                                                          |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `select(...cols)`                  | Column projection                                                                              |
| `filter(col, op, value?)`          | `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `isNull`, `isNotNull`                                   |
| `groupBy(...cols)`                 | Followed by `aggregate`                                                                        |
| `aggregate({ alias: sum\|count })` | `sum` over `number`/`bigint`; `count` counts rows even when measures are null                  |
| `sortBy` / `thenBy`                | Multi-column sort                                                                              |
| `limit(n)`                         | Applied in call order (limit-before-filter ≠ limit-after-filter)                               |
| `head(n = 5)` / `tail(n = 5)`      | Select the first or last rows in query order. Negative counts drop rows from the opposite end. |
| `toRows()`                         | Async materialization                                                                          |
| `summarizeNumericColumn(col)`      | Computes one aggregate row for a `number` column in DuckDB                                     |
| `toPlan()` / `serialize()`         | Immutable plan for agent transport                                                             |

Builders return **new** immutable queries (safe branching).

For the full Stats descriptive result and missing-value policies, use the
[Stats Frame adapters](../stats/README.md#frame-queries).

## Type conventions

- Column kinds: `string`, `number`, `boolean`, `bigint`, `timestamp`
- Money: integer minor units as **`bigint`** (öre). Prefer bigint over `number` for money — values above `Number.MAX_SAFE_INTEGER` lose precision as IEEE doubles.
- All-null `sum` → `null`. `count()` counts rows including null measures.
- Empty / all-null record arrays require an explicit schema.
- Public rows never expose DuckDB native wrapper types.

## Agent payload

Host apps register datasets with an allowlist of source columns. Frame applies
merchant scope and projects the allowed columns before running the agent plan.
The response includes the caller-visible plan and its row limit.

```ts
import {
  DatasetRegistry,
  runRegisteredQuery,
  decodeToolRows,
  frame,
} from '@hazeljs/frame';

const registry = new DatasetRegistry();
registry.register({
  id: 'sales',
  source: frame(rows)._source,
  allowedColumns: ['storeId', 'status', 'currency', 'amountOre', 'merchantId'],
  scope: { column: 'merchantId', value: 'bizaldo' },
});

const result = await runRegisteredQuery(registry, {
  datasetId: 'sales',
  plan: /* QueryPlan JSON — no SQL, paths, or URLs */,
});
const rows = decodeToolRows(result.rows);
```

Bigints crossing the JSON boundary use:

```json
{ "__hazel_bigint": "9007199254740993" }
```

See `examples/bizaldo-sales` for a full `@Agent` + `@Tool` offline demo (no LLM key).

## Semantics notes

- Timestamps compare as UTC instants.
- Ordering uses `NULLS LAST`.
- Number overflow: DuckDB `DOUBLE` follows IEEE; document and prefer `bigint` for exact integers.
- Execution budgets: `timeoutMs`, `memoryLimit`, `threads`, `maxRows` / `outputLimit` on registered queries.

## Platform support

Pinned and tested: `@duckdb/node-api@2.0.1-r.1` on Node 23 / darwin-arm64. Monorepo engines: Node `>=20`.

## Benchmarks

```bash
cd benchmarks/frame
npm install
python3 -m venv .venv && .venv/bin/pip install pandas pyarrow
npm start                # HazelFrame vs pandas on 100k rows
```

See [`benchmarks/frame`](../../benchmarks/frame) for details.

## Scripts

```bash
npm run build --workspace=@hazeljs/frame
npm test --workspace=@hazeljs/frame
npm run test:types --workspace=@hazeljs/frame
```

## License

Apache-2.0
