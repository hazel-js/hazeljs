const title = document.querySelector('#title');
const outline = document.querySelector('#outline');
const count = document.querySelector('#cell-count');
const cells = document.querySelector('#cells');
const status = document.querySelector('#status');
const runbar = document.querySelector('#runbar');
const statusAction = document.querySelector('#status-action');
const runAll = document.querySelector('#run-all');
const addCell = document.querySelector('#add-cell');
const addLast = document.querySelector('#add-last');
const download = document.querySelector('#download');
const shortcuts = document.querySelector('#shortcuts');
const showShortcuts = document.querySelector('#show-shortcuts');

let notebook;
let storageKey;
let session;
let activeId;
let running = false;
const results = new Map();
const views = new Map();
const collapsed = new Set();
const pageSize = 6;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, action) {
  const node = element('button', 'button ' + className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function showStatus(message, { error = false, action, label } = {}) {
  status.textContent = message;
  runbar.hidden = !message;
  runbar.dataset.state = error ? 'error' : 'normal';
  statusAction.hidden = !action;
  statusAction.textContent = label ?? '';
  statusAction.onclick = action ?? null;
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(notebook));
  } catch {
    showStatus('Browser storage is unavailable. Export to save your edits.', { error: true });
  }
}

function select(id) {
  activeId = id;
  for (const [cellId, view] of views) {
    const current = id === cellId;
    view.item.setAttribute('aria-current', String(current));
    view.item.tabIndex = current ? 0 : -1;
    view.card.classList.toggle('active', current);
  }
}

function focusCell(id, field = 'editor') {
  const view = views.get(id);
  select(id);
  if (field === 'editor') view.revealCode();
  const target = view[field];
  target.focus({ preventScroll: true });
  (field === 'output' ? target : view.card).scrollIntoView({ block: 'start' });
}

function focusOutline(index) {
  const { id } = notebook.cells[index];
  select(id);
  const { item } = views.get(id);
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function handleOutlineKey(event, index, id) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const positions = {
    ArrowUp: Math.max(0, index - 1),
    ArrowDown: Math.min(notebook.cells.length - 1, index + 1),
    Home: 0,
    End: notebook.cells.length - 1,
  };
  if (Object.hasOwn(positions, event.key)) {
    event.preventDefault();
    focusOutline(positions[event.key]);
    return;
  }
  if (event.shiftKey && event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) execute(index);
    return;
  }
  if (event.repeat) return;
  if (event.key === 'a' && !event.shiftKey) {
    event.preventDefault();
    insertCell(index + 1);
  } else if (event.key === 'o' && !event.shiftKey) {
    event.preventDefault();
    focusCell(id, 'output');
  } else if (event.key === '?') {
    event.preventDefault();
    shortcuts.showModal();
  }
}

function downloadFile(contents, filename, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = element('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderTable(output) {
  const block = element('div', 'table-result');
  const container = element('div', 'table-scroll');
  container.tabIndex = 0;
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'Table output');
  const table = element('table');
  const header = table.createTHead().insertRow();
  for (const column of output.columns) {
    const cell = element('th', '', column);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = table.createTBody();
  const footer = element('div', 'table-footer');
  const meta = element('span', 'table-meta');
  meta.setAttribute('aria-live', 'polite');
  const actions = element('div', 'table-actions');
  let page = 0;
  const previous = button('‹', 'small', () => {
    page -= 1;
    renderPage();
  });
  previous.setAttribute('aria-label', 'Previous rows');
  const next = button('›', 'small', () => {
    page += 1;
    renderPage();
  });
  next.setAttribute('aria-label', 'Next rows');
  const exportTable = button('CSV', 'small', () => {
    const records = [output.columns, ...output.rows];
    const csv = records.map((row) =>
      row.map((value) => '"' + value.replaceAll('"', '""') + '"').join(',')
    );
    downloadFile(csv.join('\r\n') + '\r\n', 'notebook-result.csv', 'text/csv;charset=utf-8');
  });
  exportTable.setAttribute('aria-label', 'Download available rows as CSV');
  if (output.rows.length > pageSize) actions.append(previous, next);
  actions.append(exportTable);
  footer.append(meta, actions);
  container.append(table);
  block.append(container, footer);

  function renderPage() {
    const start = page * pageSize;
    const end = Math.min(start + pageSize, output.rows.length);
    body.replaceChildren();
    for (const row of output.rows.slice(start, end)) {
      const line = body.insertRow();
      for (const value of row) line.insertCell().textContent = value;
    }
    previous.disabled = page === 0;
    next.disabled = end === output.rows.length;
    if (document.activeElement === previous && previous.disabled) next.focus();
    if (document.activeElement === next && next.disabled) previous.focus();
    const amount =
      output.rows.length <= pageSize
        ? `${end} ${end === 1 ? 'row' : 'rows'}`
        : `Rows ${start + 1}–${end} of ${output.rows.length}`;
    meta.textContent =
      output.rowCount > output.rows.length
        ? `${amount} shown from ${output.rowCount.toLocaleString()} total`
        : amount;
  }
  renderPage();
  return block;
}

function renderOutput(id) {
  const { output, indicator } = views.get(id);
  const result = results.get(id);
  const descriptions = {
    pending: 'Skipped',
    running: 'Running…',
    ok: 'Completed',
    error: 'Execution failed',
    stale: 'Out of date · Run through this cell to refresh',
  };
  const state = result?.stale ? 'stale' : result?.status;
  indicator.className = 'outline-state' + (state ? ' ' + state : '');
  indicator.textContent = { ok: '✓', error: '!', running: '…', stale: '○' }[state] ?? '';
  indicator.hidden = !indicator.textContent;
  indicator.setAttribute('aria-label', descriptions[state] ?? '');
  indicator.title = descriptions[state] ?? '';
  const label = element(
    'p',
    'output-status',
    state ? descriptions[state] : 'Run this cell to see output'
  );
  if (state) label.classList.add(state);
  output.replaceChildren(label);
  for (const item of result?.outputs ?? []) {
    if (item.kind === 'table') {
      output.append(renderTable(item));
    } else {
      output.append(element('pre', item.kind === 'error' ? 'error-output' : '', item.text));
    }
  }
}

function invalidateFrom(index) {
  for (const { id } of notebook.cells.slice(index)) {
    const result = results.get(id);
    if (!result || result.stale) continue;
    result.stale = true;
    renderOutput(id);
  }
}

function updateControls() {
  title.disabled = false;
  title.readOnly = running;
  runAll.disabled = false;
  runAll.setAttribute('aria-disabled', String(running));
  addCell.disabled = running || notebook.cells.length >= 50;
  addLast.disabled = addCell.disabled;
  download.disabled = running;
  for (const [index, view] of [...views.values()].entries()) {
    view.run.setAttribute('aria-disabled', String(running));
    view.remove.disabled = running || notebook.cells.length === 1;
    view.up.disabled = running || index === 0;
    view.down.disabled = running || index === notebook.cells.length - 1;
    view.editor.readOnly = running;
    view.name.readOnly = running;
  }
}

const syntax =
  /(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\[\s\S])*`|\b(?:as|async|await|boolean|break|case|catch|class|const|continue|default|else|export|extends|false|finally|for|from|function|if|import|in|interface|let|new|null|number|of|return|string|switch|throw|true|try|type|undefined|var|void|while)\b|\b\d+(?:\.\d+)?n?\b)/g;

function updateEditor(editor, highlight, gutter) {
  const code = editor.value;
  const fragment = document.createDocumentFragment();
  let end = 0;
  for (const match of code.matchAll(syntax)) {
    const token = match[0];
    const kind = token.startsWith('/')
      ? 'comment'
      : /^['"`]/.test(token)
        ? 'string'
        : /^\d/.test(token)
          ? 'numeric'
          : 'keyword';
    fragment.append(code.slice(end, match.index), element('span', kind, token));
    end = match.index + token.length;
  }
  fragment.append(code.slice(end), '\n');
  highlight.replaceChildren(fragment);
  const length = code.split('\n').length;
  editor.rows = Math.min(14, Math.max(3, length));
  if (gutter.dataset.lines !== String(length)) {
    gutter.dataset.lines = String(length);
    gutter.textContent = Array.from({ length }, (_, index) => index + 1).join('\n');
  }
  syncScroll(editor, highlight, gutter);
}

function syncScroll(editor, highlight, gutter) {
  highlight.scrollTop = editor.scrollTop;
  highlight.scrollLeft = editor.scrollLeft;
  gutter.scrollTop = editor.scrollTop;
}

function moveCell(index, offset, id) {
  const [cell] = notebook.cells.splice(index, 1);
  notebook.cells.splice(index + offset, 0, cell);
  activeId = id;
  renderCells();
  invalidateFrom(Math.min(index, index + offset));
  save();
  focusCell(id, 'menuButton');
}

function removeCell(index) {
  const [cell] = notebook.cells.splice(index, 1);
  activeId = notebook.cells[Math.min(index, notebook.cells.length - 1)].id;
  results.delete(cell.id);
  renderCells();
  invalidateFrom(index);
  focusCell(activeId, 'name');
  showStatus('Cell removed.', {
    label: 'Undo',
    action: () => {
      notebook.cells.splice(index, 0, cell);
      activeId = cell.id;
      renderCells();
      invalidateFrom(index);
      focusCell(cell.id, 'name');
      showStatus('Cell restored.');
      save();
    },
  });
  save();
}

function renderCells() {
  views.clear();
  outline.replaceChildren();
  cells.replaceChildren();
  count.textContent = `${notebook.cells.length} ${notebook.cells.length === 1 ? 'cell' : 'cells'}`;

  notebook.cells.forEach((cell, index) => {
    const label = element('span', 'label', cell.title || 'Untitled cell');
    const card = element('section', 'cell');
    const editor = element('textarea', 'editor');
    const number = String(index + 1).padStart(2, '0');
    const indicator = element('span', 'outline-state');
    indicator.setAttribute('role', 'img');
    const item = button('', 'outline-cell', () => focusCell(cell.id));
    item.title = label.textContent;
    item.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown Home End Enter Shift+Enter A O');
    item.addEventListener('keydown', (event) => handleOutlineKey(event, index, cell.id));
    item.append(element('span', 'number', number), label, indicator);
    const listItem = element('li');
    listItem.append(item);
    outline.append(listItem);

    const name = element('input', 'cell-title');
    name.value = cell.title;
    name.maxLength = 120;
    name.placeholder = 'Untitled cell';
    name.setAttribute('aria-label', `Cell ${index + 1} title`);
    name.addEventListener('input', () => {
      cell.title = name.value;
      label.textContent = name.value || 'Untitled cell';
      item.title = label.textContent;
      save();
    });
    const run = button('▶ Run through', 'run-cell small', () => execute(index));
    run.setAttribute('aria-label', `Run through cell ${index + 1}`);
    run.setAttribute('aria-keyshortcuts', 'Shift+Enter');
    run.title = 'Run through this cell (Shift+Enter)';
    const menu = element('details', 'menu');
    const menuButton = element('summary', 'button small', '⋯');
    menuButton.setAttribute('aria-label', `Actions for cell ${index + 1}`);
    const panel = element('div', 'menu-panel');
    const up = button('Move up', 'small', () => moveCell(index, -1, cell.id));
    const down = button('Move down', 'small', () => moveCell(index, 1, cell.id));
    const remove = button('Remove cell', 'small delete-cell', () => removeCell(index));
    panel.append(up, down, remove);
    menu.append(menuButton, panel);
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        event.preventDefault();
        menu.open = false;
        menuButton.focus();
      }
    });

    editor.value = cell.source;
    editor.maxLength = 24000;
    editor.wrap = 'off';
    editor.spellcheck = false;
    editor.setAttribute('autocapitalize', 'off');
    editor.setAttribute('aria-label', `Cell ${index + 1} TypeScript code`);
    editor.placeholder = 'Write TypeScript, then press Shift+Enter';
    const frame = element('div', 'editor-frame');
    frame.id = `editor-${cell.id}`;
    const gutter = element('div', 'gutter');
    const highlight = element('pre', 'highlight');
    gutter.setAttribute('aria-hidden', 'true');
    highlight.setAttribute('aria-hidden', 'true');
    const area = element('div', 'edit-area');
    area.append(highlight, editor);
    frame.append(gutter, area);
    editor.addEventListener('scroll', () => syncScroll(editor, highlight, gutter));
    editor.addEventListener('input', () => {
      cell.source = editor.value;
      updateEditor(editor, highlight, gutter);
      invalidateFrom(index);
      save();
    });
    card.addEventListener('focusin', () => select(cell.id));
    card.addEventListener('keydown', (event) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing
      )
        return;
      if (event.key === 'Escape' && !event.shiftKey) {
        event.preventDefault();
        if (!event.repeat) focusOutline(index);
      } else if (event.key === 'Enter' && event.shiftKey) {
        event.preventDefault();
        if (!event.repeat) execute(index);
      }
    });

    const toggle = button('', 'code-toggle', () => {
      if (collapsed.has(cell.id)) collapsed.delete(cell.id);
      else collapsed.add(cell.id);
      updateCollapse();
      if (!frame.hidden) syncScroll(editor, highlight, gutter);
    });
    toggle.setAttribute('aria-controls', frame.id);
    function updateCollapse() {
      frame.hidden = collapsed.has(cell.id);
      toggle.setAttribute('aria-expanded', String(!frame.hidden));
      toggle.textContent = frame.hidden ? 'Show code' : 'Hide code';
    }
    function revealCode() {
      if (!collapsed.delete(cell.id)) return;
      updateCollapse();
      syncScroll(editor, highlight, gutter);
    }
    const codeToolbar = element('div', 'code-toolbar');
    codeToolbar.append(element('span', 'language', 'TypeScript'), toggle);
    const header = element('div', 'cell-header');
    header.append(element('span', 'number cell-index', number), name, run, menu);
    const output = element('div', 'outputs');
    output.tabIndex = -1;
    output.setAttribute('role', 'region');
    output.setAttribute('aria-label', `Output for cell ${index + 1}`);
    card.append(header, codeToolbar, frame, output);
    cells.append(card);
    views.set(cell.id, {
      card,
      editor,
      item,
      indicator,
      name,
      output,
      run,
      remove,
      up,
      down,
      toggle,
      menuButton,
      menu,
      revealCode,
    });
    updateCollapse();
    updateEditor(editor, highlight, gutter);
    renderOutput(cell.id);
  });
  select(activeId);
  updateControls();
}

async function execute(index) {
  if (running) return;
  running = true;
  updateControls();
  const selection = notebook.cells.slice(0, index + 1);
  invalidateFrom(index + 1);
  for (const cell of selection) results.set(cell.id, { status: 'running' });
  for (const { id } of selection) renderOutput(id);
  showStatus(`Running ${selection.length} ${selection.length === 1 ? 'cell' : 'cells'}…`);

  try {
    const response = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Notebook-Session': session },
      body: JSON.stringify({ title: notebook.title, cells: selection }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? 'Could not run the notebook.');
    for (const result of payload.results) results.set(result.id, result);
    const failed = payload.results.findIndex((result) => result.status === 'error');
    if (failed < 0) {
      showStatus(`${selection.length} ${selection.length === 1 ? 'cell' : 'cells'} completed.`);
    } else {
      const id = payload.results[failed].id;
      showStatus(`Run stopped at cell ${failed + 1}.`, {
        error: true,
        label: 'Go to error',
        action: () => focusCell(id),
      });
    }
  } catch (error) {
    for (const { id } of selection) results.delete(id);
    showStatus(error.message, { error: true });
  } finally {
    running = false;
    for (const { id } of selection) renderOutput(id);
    updateControls();
  }
}

title.addEventListener('input', () => {
  notebook.title = title.value.trim() || 'Untitled notebook';
  save();
});
title.addEventListener('blur', () => {
  if (notebook) title.value = notebook.title;
});
runAll.addEventListener('click', () => execute(notebook.cells.length - 1));
function insertCell(index) {
  if (running || notebook.cells.length >= 50) return;
  const cell = { id: crypto.randomUUID(), title: 'Untitled cell', source: '' };
  notebook.cells.splice(index, 0, cell);
  activeId = cell.id;
  renderCells();
  invalidateFrom(index + 1);
  showStatus('Cell added.');
  save();
  focusCell(cell.id);
}
addCell.addEventListener('click', () => insertCell(notebook.cells.length));
addLast.addEventListener('click', () => insertCell(notebook.cells.length));
showShortcuts.addEventListener('click', () => shortcuts.showModal());
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.isComposing || shortcuts.open || !notebook) return;
  if (
    event.key === 'Enter' &&
    event.shiftKey &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey
  ) {
    event.preventDefault();
    if (!event.repeat) execute(notebook.cells.length - 1);
  }
});
document.addEventListener('click', (event) => {
  for (const { menu } of views.values()) {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  }
});
download.addEventListener('click', () => {
  const contents = JSON.stringify(notebook, null, 2) + '\n';
  const name =
    (notebook.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'notebook') + '.hnb.json';
  downloadFile(contents, name, 'application/json');
});

async function openNotebook() {
  showStatus('Loading notebook…');
  try {
    const response = await fetch('/api/notebook');
    if (!response.ok) throw new Error('Could not load the notebook.');
    const payload = await response.json();
    notebook = payload.notebook;
    session = payload.session;
    storageKey = 'hazel-notebook:' + payload.key;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.title && Array.isArray(saved.cells) && saved.cells.length) notebook = saved;
    } catch {
      // The initial notebook is still available if browser storage cannot be read.
    }
    activeId = notebook.cells[0].id;
    title.value = notebook.title;
    renderCells();
    addLast.hidden = false;
    showStatus('');
  } catch (error) {
    showStatus(error.message, { error: true });
  }
}

openNotebook();
