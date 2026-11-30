#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { startNotebook } from './index';

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    options: { port: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('Usage: hazel-notebook [notebook.hnb.json] [--port 4321]');
    return;
  }
  const port = Number(values.port ?? 4321);
  if (positionals.length > 1 || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('Usage: hazel-notebook [notebook.hnb.json] [--port 4321]');
  }

  const notebook = await startNotebook({ file: positionals[0], port });
  console.log(`HazelJS Notebook is running at ${notebook.url}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
