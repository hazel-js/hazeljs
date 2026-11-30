# @hazeljs/notebook

Run TypeScript notebooks in a local browser workspace powered by Node.js.

## Try the Frame notebook

From the HazelJS repository root, with the workspace dependencies installed:

```bash
npm run build --workspace=@hazeljs/frame
npm --prefix benchmarks/frame run notebook:ui
```

Open the URL printed in the terminal. The demo uses `@hazeljs/frame` to query
10,000 fictional students, preview the roster, rank scores, and compare classes.

## Start a notebook

Build the package with `npm run build --workspace=@hazeljs/notebook`. Run
`node packages/notebook/dist/cli.js` for a blank notebook, or pass a
`.hnb.json` file to launch it. The executable is `hazel-notebook` when
installed as a package. Use `--port` to choose a different port.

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

## Keyboard navigation

Open **Shortcuts** in the toolbar for the full list. Press **Esc** in a cell to
return to the outline, use **↑** and **↓** to select a cell, and press **Enter**
to edit it. In the outline, **A** inserts a cell below the selection, **O** jumps
to its output, and **?** opens the guide. **Ctrl+Shift+Enter** on Windows and
Linux or **⌘+Shift+Enter** on macOS runs all cells.

The server binds to loopback. Run only code you trust. Each run uses a new
Node.js process with access to your local files, environment, and network.
