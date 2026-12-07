/**
 * ensureDaemon must reject (not crash the process) when the daemon cannot be spawned.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ensureDaemon } from '../../src/node/ensure-daemon';

describe('ensureDaemon spawn failure', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hazel-spawn-err-'));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('rejects with the spawn error instead of an unhandled error event', async () => {
    await expect(
      ensureDaemon({
        home: tmp,
        projectRoot: path.join(tmp, 'does-not-exist'),
        hazeldScript: path.join(tmp, 'hazeld.js'),
        timeoutMs: 1000,
      })
    ).rejects.toThrow(/Failed to start hazeld/);
  });
});
