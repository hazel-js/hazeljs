# @hazeljs/notebook

Run TypeScript notebooks in a local browser workspace powered by Node.js.

[![npm version](https://img.shields.io/npm/v/@hazeljs/notebook.svg)](https://www.npmjs.com/package/@hazeljs/notebook)
[![npm downloads](https://img.shields.io/npm/dm/@hazeljs/notebook)](https://www.npmjs.com/package/@hazeljs/notebook)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

## Features

- **Browser workspace** – Edit and run TypeScript cells in a local notebook.
- **Ordered execution** – Run the entire notebook or rerun through a selected cell with shared variables and imports.
- **Tabular output** – Display arrays of records, page through results, and download available rows as CSV.
- **Portable notebooks** – Export your work as a `.hnb.json` file and reopen it from the command line.
- **Node.js integration** – Use top-level `await`, local modules, and npm packages installed in your project.

## Installation

```bash
npm install @hazeljs/notebook
```

Requires **Node.js 20 or later**.

## Quick Start

Start a blank notebook from your project directory.

```bash
npm exec -- hazel-notebook
```

Open the URL printed in the terminal. Add a TypeScript cell, paste the example,
and select **Run all** to display a table.

```typescript
const scores = [
  { student: 'Ari', score: 92 },
  { student: 'Jo', score: 81 },
  { student: 'Sam', score: 87 },
];

display(scores.filter(({ score }) => score >= 85));
```

Export the notebook from the toolbar. To reopen the saved file on a specific
port, pass its path and `--port`.

```bash
npm exec -- hazel-notebook ./scores.hnb.json --port 4322
```

## Running and Saving Cells

- **Run all** runs each cell in order. **Run through** or **Shift+Enter**
  reruns the notebook from the first cell through that cell. Earlier cells may
  repeat side effects. Variables and imports are shared within each run.
- Jump to a cell from the outline. Use its actions menu to move or remove it,
  or **Hide code** to focus on output. After removing a cell, use **Undo** in
  the status bar to restore it.
- Call `display(value)` or `console.table(value)` to render arrays of records
  as tables. Use the table controls to page through or download the available
  rows as CSV. Use `console.log()` for text output. Cells support top-level
  `await`. The runner transpiles TypeScript without type-checking.
- Edits are saved in the current browser for that notebook and port. **Export**
  downloads the document as JSON so it can be reopened with the CLI.
- Imports and relative paths resolve from the notebook file's directory, or
  from the current working directory for a blank notebook.

## Keyboard Navigation

Open **Shortcuts** in the toolbar for the full list. Press **Esc** in a cell to
return to the outline, use **↑** and **↓** to select a cell, and press **Enter**
to edit it. In the outline, **A** inserts a cell below the selection, **O** jumps
to its output, and **?** opens the guide. **Ctrl+Shift+Enter** on Windows and
Linux or **⌘+Shift+Enter** on macOS runs all cells.

The server binds to loopback. Run only code you trust. Each run uses a new
Node.js process with access to your local files, environment, and network.

## Examples

The [Frame student notebook](https://github.com/hazel-js/hazeljs/blob/main/benchmarks/frame/students.hnb.json)
uses `@hazeljs/frame` to query 10,000 fictional students, preview the roster, rank
scores, and compare classes. From a HazelJS source checkout, install the root
and benchmark dependencies, then run the demo.

```bash
npm ci
npm run build --workspace=@hazeljs/frame
npm --prefix benchmarks/frame ci
npm --prefix benchmarks/frame run notebook:ui
```

Open the URL printed in the terminal to edit and run the cells.

## License

Apache-2.0

## Links

- [Documentation](https://hazeljs.ai/docs/packages/notebook)
- [GitHub](https://github.com/hazel-js/hazeljs)
- [Issues](https://github.com/hazel-js/hazeljs/issues)
- [Homepage](https://hazeljs.ai)
