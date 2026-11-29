/** Clears prior evidence once per Jest run (separate process from tests). */
import * as fs from 'node:fs';
import * as path from 'node:path';

export = async function globalSetup(): Promise<void> {
  const dir = path.resolve(__dirname, '../../results');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.evidence.json'), '[]');
  fs.writeFileSync(path.join(dir, '.benchmarks.json'), '[]');
};
