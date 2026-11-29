import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { executeCells } from './execute';
import { parseNotebook } from './model';

export type { CellResult, Notebook, NotebookCell, Output } from './model';

export interface NotebookOptions {
  file?: string;
  port?: number;
}

const HOST = '127.0.0.1';
const assets: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

const starter = {
  title: 'Untitled notebook',
  cells: [
    {
      id: 'first-cell',
      title: 'Hello, TypeScript',
      source: 'const message: string = "Hello from HazelJS";\ndisplay(message);',
    },
  ],
};

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const data of request) {
    const chunk = Buffer.from(data);
    size += chunk.length;
    if (size <= 2 * 1024 * 1024) chunks.push(chunk);
  }
  if (size > 2 * 1024 * 1024) throw new Error('Notebook request is too large.');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function startNotebook(options: NotebookOptions = {}): Promise<{
  url: string;
  close(): Promise<void>;
}> {
  const file = options.file && resolve(options.file);
  const cwd = file ? dirname(file) : process.cwd();
  const notebook = file ? parseNotebook(JSON.parse(await readFile(file, 'utf8'))) : starter;
  const session = randomUUID();
  let origin = '';
  let busy = false;

  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    );

    if (`http://${request.headers.host}` !== origin) {
      return json(response, 403, {
        error: 'Use the local notebook address printed in the terminal.',
      });
    }

    if (request.method === 'GET') {
      const path = request.url ?? '';
      const asset = Object.hasOwn(assets, path) && assets[path];
      if (asset) {
        try {
          const content = await readFile(join(__dirname, '../public', asset[0]));
          response.writeHead(200, { 'Content-Type': asset[1] });
          return response.end(content);
        } catch {
          return json(response, 500, { error: 'Notebook assets could not be loaded.' });
        }
      }
      if (request.url === '/api/notebook') {
        return json(response, 200, { notebook, key: file ?? cwd, session });
      }
    }

    if (request.method !== 'POST' || request.url !== '/api/run') {
      return json(response, 404, { error: 'Route not found.' });
    }
    if (
      request.headers.origin !== origin ||
      request.headers['x-notebook-session'] !== session ||
      request.headers['content-type']?.split(';')[0] !== 'application/json'
    ) {
      return json(response, 403, { error: 'Run requests must come from this notebook session.' });
    }
    if (busy) return json(response, 409, { error: 'A run is already in progress.' });

    busy = true;
    try {
      let cells;
      try {
        cells = parseNotebook(await readBody(request)).cells;
      } catch (error) {
        return json(response, 400, { error: (error as Error).message });
      }
      const results = await executeCells(cells, cwd);
      return json(response, 200, { results });
    } catch (error) {
      return json(response, 500, { error: (error as Error).message });
    } finally {
      busy = false;
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 4321, HOST, () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('No notebook address.'));
      origin = `http://${HOST}:${address.port}`;
      resolve();
    });
  });
  return {
    url: origin,
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      ),
  };
}
