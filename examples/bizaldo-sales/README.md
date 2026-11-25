# Bizaldo sales analytics (HazelFrame)

Offline demo for the question:

> Which five stores collected the most in completed SEK sales last week?

“Last week” is the previous completed Monday–Sunday week in `Europe/Stockholm`, with a fixed reference instant (`2024-03-20 12:00` Stockholm) for repeatability. Bounds are UTC `[start, end)`.

## Run (no LLM key)

```bash
# from monorepo root
npm run build --workspace=@hazeljs/frame
cd examples/bizaldo-sales
npm install
npx ts-node src/run-offline.ts
```

This registers a `@Tool` on `BizaldoSalesAgent`, loads `payloads/top-stores-last-week.json`, and invokes the tool handler directly. Fluent API rows and tool rows must match.

## Fixture edge cases

- Tie between GOT and STH at 8000 öre (ordered by `storeId` asc)
- Sale on inclusive week start and exclusive week end
- Pending sale and non-SEK sale excluded
- Other merchant excluded by host scope
