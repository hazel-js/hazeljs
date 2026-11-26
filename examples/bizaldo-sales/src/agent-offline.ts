/**
 * Optional advanced demo: same top-stores answer via a HazelJS @Tool.
 * No LLM key — calls the tool handler directly.
 */

import { AgentRuntime } from '@hazeljs/agent';
import { DatasetRegistry, frame } from '@hazeljs/frame';
import * as fs from 'fs';
import * as path from 'path';
import { EXPECTED_TOP5, SALES } from './fixtures';
import { buildTopStoresQuery } from './query';
import { BizaldoSalesAgent, decodeAgentRows } from './sales-agent';

async function main(): Promise<void> {
  const fluentRows = await buildTopStoresQuery(SALES).toRows();

  const registry = new DatasetRegistry();
  registry.register({
    id: 'bizaldo-sales',
    source: frame(SALES)._source,
    allowedColumns: ['merchantId', 'storeId', 'status', 'currency', 'amountOre', 'soldAt'],
    scope: { column: 'merchantId', value: 'bizaldo' },
  });

  const agent = new BizaldoSalesAgent(registry);
  const runtime = new AgentRuntime({ defaultMaxSteps: 1 });
  runtime.registerAgent(BizaldoSalesAgent as unknown as new (...args: unknown[]) => unknown);
  runtime.registerAgentInstance('bizaldo-sales-agent', agent);

  const payload = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'payloads', 'top-stores-last-week.json'), 'utf8'),
  ) as { datasetId: string; plan: unknown };

  const toolRows = decodeAgentRows(await agent.query_sales(payload));

  const same =
    JSON.stringify(fluentRows, (_, v) => (typeof v === 'bigint' ? v.toString() : v)) ===
    JSON.stringify(toolRows, (_, v) => (typeof v === 'bigint' ? v.toString() : v));

  console.log('Fluent:', fluentRows);
  console.log('Tool:  ', toolRows);
  console.log('Match: ', same && deepEq(fluentRows, EXPECTED_TOP5) ? 'OK' : 'FAIL');
  if (!same || !deepEq(fluentRows, EXPECTED_TOP5)) process.exitCode = 1;
}

function deepEq(a: unknown, b: unknown): boolean {
  return (
    JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? v.toString() : v)) ===
    JSON.stringify(b, (_, v) => (typeof v === 'bigint' ? v.toString() : v))
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
