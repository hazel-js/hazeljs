import { createRequire } from 'node:module';
import { join } from 'node:path';
import { inspect } from 'node:util';
import type { Output, WorkerMessage } from './model';

const send = (message: WorkerMessage): void => {
  process.send?.(message);
};

function format(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, 4000);
  return inspect(value, { depth: 3, maxArrayLength: 30, maxStringLength: 500 }).slice(0, 4000);
}

function display(value: unknown): void {
  if (Array.isArray(value) && value.length > 0) {
    const sample: unknown[] = value.slice(0, 100);
    if (sample.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))) {
      const records = sample as Record<string, unknown>[];
      const columns = [...new Set(records.flatMap((row) => Object.keys(row)))].slice(0, 20);
      if (columns.length > 0) {
        const rows = records.map((row) => columns.map((key) => format(row[key]).slice(0, 160)));
        output({ kind: 'table', columns, rows, rowCount: value.length });
        return;
      }
    }
  }
  output({ kind: 'text', text: format(value) });
}

let outputSize = 0;
function output(value: Output): void {
  const limit = 256 * 1024;
  if (outputSize > limit) return;
  outputSize += Buffer.byteLength(JSON.stringify(value));
  send({
    type: 'output',
    output: outputSize > limit ? { kind: 'text', text: 'Output limit reached.' } : value,
  });
}

process.once('message', async (script: string) => {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const notebookRequire = createRequire(join(process.cwd(), 'package.json'));
  const notebookConsole = {
    log: (...values: unknown[]) => output({ kind: 'text', text: values.map(format).join(' ') }),
    info: (...values: unknown[]) => output({ kind: 'text', text: values.map(format).join(' ') }),
    warn: (...values: unknown[]) => output({ kind: 'text', text: values.map(format).join(' ') }),
    error: (...values: unknown[]) => output({ kind: 'error', text: values.map(format).join(' ') }),
    table: display,
  };

  try {
    const run = new AsyncFunction(
      'require',
      'exports',
      'display',
      'console',
      '__notebookCell',
      script
    );
    await run(notebookRequire, {}, display, notebookConsole, (index: number) =>
      send({ type: 'start', index })
    );
    send({ type: 'done' });
  } catch (error) {
    send({ type: 'done', error: format(error) });
  }
});
