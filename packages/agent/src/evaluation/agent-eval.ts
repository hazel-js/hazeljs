/**
 * Agent evaluation helpers — composes with @hazeljs/eval when installed.
 */

function loadEval(): typeof import('@hazeljs/eval') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Keep the optional peer lazy and the helpers synchronous.
  return require('@hazeljs/eval') as typeof import('@hazeljs/eval');
}

export interface AgentEvalCase {
  id: string;
  input: string;
  expectedToolCalls: string[];
}

export interface AgentEvalResult {
  caseId: string;
  trajectoryScore: number;
  toolAccuracy: number;
}

export function evaluateAgentTrajectory(
  testCase: AgentEvalCase,
  actualToolCalls: string[]
): AgentEvalResult {
  const { trajectoryScore, toolCallAccuracy } = loadEval();
  return {
    caseId: testCase.id,
    trajectoryScore: trajectoryScore(testCase.expectedToolCalls, actualToolCalls),
    toolAccuracy: toolCallAccuracy(testCase.expectedToolCalls, actualToolCalls),
  };
}

export function trajectoryScore(expected: string[], actual: string[]): number {
  return loadEval().trajectoryScore(expected, actual);
}

export function toolCallAccuracy(expected: string[], actual: string[]): number {
  return loadEval().toolCallAccuracy(expected, actual);
}
