import { Agent, Tool } from '@hazeljs/agent';
import {
  DatasetRegistry,
  decodeToolRows,
  runRegisteredQuery,
  type QueryToolResponse,
} from '@hazeljs/frame';

@Agent({
  name: 'bizaldo-sales-agent',
  description: 'Read-only sales analytics for Bizaldo merchants',
})
export class BizaldoSalesAgent {
  constructor(private readonly registry: DatasetRegistry) {}

  @Tool({
    name: 'query_sales',
    description:
      'Run a structured read-only sales query against a registered dataset. Accepts a dataset ID and a HazelFrame query plan (no SQL).',
    parameters: [
      { name: 'datasetId', type: 'string', description: 'Registered dataset id', required: true },
      {
        name: 'plan',
        type: 'object',
        description: 'Serialized HazelFrame QueryPlan (ops + schema only)',
        required: true,
      },
    ],
    readOnly: true,
    idempotent: true,
    riskLevel: 'low',
    timeout: 30_000,
  })
  async query_sales(input: { datasetId: string; plan: unknown }): Promise<QueryToolResponse> {
    return runRegisteredQuery(this.registry, input, {
      outputLimit: 100,
      timeoutMs: 30_000,
      memoryLimit: '256MB',
      threads: 2,
    });
  }
}

export function decodeAgentRows(response: QueryToolResponse) {
  return decodeToolRows(response.rows);
}
