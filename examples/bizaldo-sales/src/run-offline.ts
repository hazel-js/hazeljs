/**
 * Offline Bizaldo demo — no LLM key required.
 * Invokes the registered @Tool handler directly with a checked-in payload.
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
  const source = frame(SALES)._source;
  registry.register({
    id: 'bizaldo-sales',
    source,
    allowedColumns: ['merchantId', 'storeId', 'status', 'currency', 'amountOre', 'soldAt'],
    scope: { column: 'merchantId', value: 'bizaldo' },
  });

  const agent = new BizaldoSalesAgent(registry);
  const runtime = new AgentRuntime({ defaultMaxSteps: 1 });
  // Demonstrate the real Agent OS registration path (tool still invoked offline below).
  runtime.registerAgent(BizaldoSalesAgent as unknown as new (...args: unknown[]) => unknown);
  runtime.registerAgentInstance('bizaldo-sales-agent', agent);

  const payloadPath = path.join(__dirname, '..', 'payloads', 'top-stores-last-week.json');
  const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8')) as {
    datasetId: string;
    plan: unknown;
  };

  // Offline: call the tool method directly (no LLM).
  const toolResult = await agent.query_sales(payload);
  const toolRows = decodeAgentRows(toolResult);

  const same =
    JSON.stringify(fluentRows, (_, v) => (typeof v === 'bigint' ? v.toString() : v)) ===
    JSON.stringify(toolRows, (_, v) => (typeof v === 'bigint' ? v.toString() : v));

  console.log('Reference question: Which five stores collected the most in completed SEK sales last week?');
  console.log('Fluent API rows:', fluentRows);
  console.log('Tool rows:      ', toolRows);
  console.log('Expected:       ', EXPECTED_TOP5);
  console.log('Fluent === Tool:', same);
  console.log('Matches expected:', deepEq(fluentRows, EXPECTED_TOP5));
  console.log('Normalized plan ops:', (toolResult.normalizedPlan as { ops: unknown[] }).ops?.length);

  if (!same || !deepEq(fluentRows, EXPECTED_TOP5)) {
    process.exitCode = 1;
    console.error('FAIL: results did not match.');
  } else {
    console.log('OK');
  }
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
