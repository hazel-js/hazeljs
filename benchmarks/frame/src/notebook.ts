import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';

export interface NotebookCell {
  title: string;
  run(): Promise<readonly object[]>;
}

async function runCell(cell: NotebookCell): Promise<void> {
  console.log(cell.title);
  console.table(await cell.run());
}

export async function runNotebook(
  cells: readonly NotebookCell[],
  interactive: boolean
): Promise<void> {
  const runAll = async (): Promise<void> => {
    for (const cell of cells) {
      await runCell(cell);
    }
  };

  if (!interactive) {
    await runAll();
    return;
  }

  const listCells = (): void => {
    console.log('Notebook cells');
    cells.forEach((cell, index) => console.log(`  ${index + 1}. ${cell.title}`));
    console.log('Enter a cell number, all, list, or exit.');
  };

  const input = createInterface({ input: stdin, output: stdout, prompt: 'frame> ' });
  try {
    listCells();
    input.prompt();
    for await (const line of input) {
      const command = line.trim().toLowerCase();
      if (command === 'exit') break;

      try {
        if (command === 'all') {
          await runAll();
        } else if (command === 'list') {
          listCells();
        } else if (command) {
          const cell = cells[Number(command) - 1];
          if (cell) {
            await runCell(cell);
          } else {
            console.log('Unknown cell. Enter list to see available commands.');
          }
        }
      } catch (error) {
        console.error(error);
      }
      input.prompt();
    }
  } finally {
    input.close();
  }
}
