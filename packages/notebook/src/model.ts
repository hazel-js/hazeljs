export interface NotebookCell {
  id: string;
  title: string;
  source: string;
}

export interface Notebook {
  title: string;
  cells: NotebookCell[];
}

export type Output =
  | { kind: 'text' | 'error'; text: string }
  | { kind: 'table'; columns: string[]; rows: string[][]; rowCount: number };

export interface CellResult {
  id: string;
  status: 'pending' | 'running' | 'ok' | 'error';
  outputs: Output[];
}

export type WorkerMessage =
  | { type: 'start'; index: number }
  | { type: 'output'; output: Output }
  | { type: 'done'; error?: string };

export function parseNotebook(value: unknown): Notebook {
  const notebook = value as Partial<Notebook> | null;
  if (
    !notebook ||
    typeof notebook.title !== 'string' ||
    !notebook.title.trim() ||
    notebook.title.length > 120 ||
    !Array.isArray(notebook.cells) ||
    notebook.cells.length < 1 ||
    notebook.cells.length > 50
  ) {
    throw new Error('A notebook needs a title and 1 to 50 cells.');
  }

  const ids = new Set<string>();
  const cells = notebook.cells.map((cell) => {
    if (
      !cell ||
      typeof cell.id !== 'string' ||
      !/^[\w-]{1,80}$/.test(cell.id) ||
      ids.has(cell.id) ||
      typeof cell.title !== 'string' ||
      cell.title.length > 120 ||
      typeof cell.source !== 'string' ||
      cell.source.length > 24_000
    ) {
      throw new Error('Each cell needs a unique ID, a title, and up to 24,000 characters of code.');
    }
    ids.add(cell.id);
    return { id: cell.id, title: cell.title, source: cell.source };
  });
  return { title: notebook.title, cells };
}
