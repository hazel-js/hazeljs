import type { NDArray } from '../core/ndarray';
import { itemsize, isDType } from '../core/dtype';
import { NumericError, ShapeError } from '../errors';
import { choleskyTypeScript, solveTypeScript } from '../linear-algebra/decompositions';
import { matmulTypeScript } from '../linear-algebra/matrix-product';

export type BackendCapabilities = {
  name: string;
  simd: boolean;
  gpu: boolean;
  native: boolean;
  dtypes: string[];
};

export type OperationDescriptor = {
  op: string;
  shapes?: readonly (readonly number[])[];
  dtype?: string;
  dtypes?: readonly string[];
};

export type ExecutionOptions = {
  backend?: string;
};

export interface NumericBackend {
  readonly name: string;
  capabilities(): BackendCapabilities;
  supports(operation: OperationDescriptor): boolean;
  execute(
    operation: OperationDescriptor,
    inputs: readonly NDArray[],
    options?: ExecutionOptions
  ): NDArray;
}

const backends = new Map<string, NumericBackend>();
let defaultBackend = 'auto';

const kernels = new Map<string, { arity: number; run: (inputs: readonly NDArray[]) => NDArray }>([
  ['matmul', { arity: 2, run: ([a, b]): NDArray => matmulTypeScript(a, b) }],
  ['solve', { arity: 2, run: ([a, b]): NDArray => solveTypeScript(a, b) }],
  ['cholesky', { arity: 1, run: ([a]): NDArray => choleskyTypeScript(a) }],
]);

export function registerBackend(backend: NumericBackend): void {
  backends.set(backend.name, backend);
}

export function listBackends(): string[] {
  return [...backends.keys()];
}

export function getBackend(name = 'typescript'): NumericBackend {
  const b = backends.get(name);
  if (!b) throw new Error(`Backend unavailable: ${name}`);
  return b;
}

export const typescriptBackend: NumericBackend = {
  name: 'typescript',
  capabilities: () => ({
    name: 'typescript',
    simd: false,
    gpu: false,
    native: false,
    dtypes: [
      'bool',
      'int8',
      'uint8',
      'int16',
      'uint16',
      'int32',
      'uint32',
      'int64',
      'uint64',
      'float32',
      'float64',
    ],
  }),
  supports: ({ op }) => kernels.has(op),
  execute: ({ op }, inputs) => {
    const kernel = kernels.get(op);
    if (!kernel) throw new NumericError(`TypeScript backend does not support "${op}"`);
    if (inputs.length !== kernel.arity)
      throw new ShapeError(`${op} requires ${kernel.arity} inputs`);
    return kernel.run(inputs);
  },
};

registerBackend(typescriptBackend);

export function configure(opts: {
  backend?: string;
  maxThreads?: number;
  deterministic?: boolean;
  memoryLimitBytes?: number;
  parallel?: boolean;
}): void {
  if (opts.backend !== undefined) {
    if (opts.backend !== 'auto') getBackend(opts.backend);
    defaultBackend = opts.backend;
  }
}

function selectBackend(operation: OperationDescriptor, choice = defaultBackend): NumericBackend {
  if (choice !== 'auto') {
    const backend = getBackend(choice);
    if (backend.supports(operation)) return backend;
    throw new NumericError(`Backend "${choice}" does not support "${operation.op}"`);
  }
  for (const backend of backends.values()) {
    if (backend.name !== 'typescript' && backend.supports(operation)) return backend;
  }
  const fallback = getBackend('typescript');
  if (fallback.supports(operation)) return fallback;
  throw new NumericError(`No backend supports "${operation.op}"`);
}

export function execute(
  op: string,
  inputs: readonly NDArray[],
  options: ExecutionOptions = {}
): NDArray {
  const operation = {
    op,
    shapes: inputs.map((input) => input.shape),
    dtype: inputs[0]?.dtype,
    dtypes: inputs.map((input) => input.dtype),
  };
  return selectBackend(operation, options.backend).execute(operation, inputs, options);
}

export function explain(opts: {
  operation: string;
  shape?: readonly number[];
  shapes?: readonly (readonly number[])[];
  dtype?: string;
  dtypes?: readonly string[];
  backend?: string;
}): {
  selectedBackend: string;
  reason: string;
  estimatedMemoryBytes?: number;
} {
  const shapes = opts.shapes ?? (opts.shape ? [opts.shape] : undefined);
  const backend = selectBackend(
    {
      op: opts.operation,
      shapes,
      dtype: opts.dtype ?? opts.dtypes?.[0],
      dtypes: opts.dtypes,
    },
    opts.backend
  );
  const bytes = shapes?.reduce((total, shape, i) => {
    const dtype = opts.dtypes?.[i] ?? opts.dtype;
    const size = dtype && isDType(dtype) ? itemsize(dtype) : 8;
    return total + size * shape.reduce((p, d) => p * d, 1);
  }, 0);
  return {
    selectedBackend: backend.name,
    reason:
      (opts.backend ?? defaultBackend) === 'auto'
        ? backend.name === 'typescript'
          ? 'TypeScript fallback'
          : 'First registered backend supporting the operation'
        : 'Explicit backend selection',
    estimatedMemoryBytes: bytes,
  };
}

export const numeric = {
  registerBackend,
  listBackends,
  getBackend,
  configure,
  execute,
  explain,
};
