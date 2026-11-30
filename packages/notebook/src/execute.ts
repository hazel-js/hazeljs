import { fork } from 'node:child_process';
import { join } from 'node:path';
import ts from 'typescript';
import type { CellResult, NotebookCell, WorkerMessage } from './model';

export async function executeCells(cells: NotebookCell[], cwd: string): Promise<CellResult[]> {
  const results: CellResult[] = cells.map(({ id }) => ({ id, status: 'pending', outputs: [] }));
  const offsets: number[] = [];
  const sections = cells.map(({ source }, index) => {
    const section = `\n;__notebookCell(${index});\n${source}\n`;
    offsets.push((offsets[index - 1] ?? 0) + section.length);
    return section;
  });
  const compiled = ts.transpileModule(sections.join(''), {
    fileName: 'notebook.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  const errors = (compiled.diagnostics ?? []).filter(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error
  );
  if (errors.length) {
    for (const error of errors) {
      const index = offsets.findIndex((end) => (error.start ?? 0) < end);
      const result = results[index < 0 ? results.length - 1 : index];
      result.status = 'error';
      result.outputs.push({
        kind: 'error',
        text: ts.flattenDiagnosticMessageText(error.messageText, '\n'),
      });
    }
    return results;
  }

  return new Promise((resolve) => {
    const child = fork(join(__dirname, 'worker.js'), [], {
      cwd,
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    let current = 0;
    let settled = false;
    const finish = (error?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const result = results[current];
      if (error !== undefined) {
        result.status = 'error';
        result.outputs.push({ kind: 'error', text: error });
      } else {
        result.status = 'ok';
      }
      child.kill('SIGKILL');
      resolve(results);
    };
    const timer = setTimeout(() => finish('Execution timed out after 15 seconds.'), 15_000);
    child.on('error', (error) => finish(error.message));
    child.on('exit', (code, signal) =>
      finish(`Node.js exited before the run finished (${signal ?? code}).`)
    );
    child.on('message', (message: WorkerMessage | null) => {
      if (settled || !message) return;
      if (message.type === 'start') {
        if (!Number.isInteger(message.index) || !results[message.index]) return;
        if (results[current].status === 'running') results[current].status = 'ok';
        current = message.index;
        results[current].status = 'running';
      } else if (message.type === 'output') {
        results[current].outputs.push(message.output);
      } else if (message.type === 'done') {
        finish(message.error);
      }
    });
    child.send(compiled.outputText);
  });
}
