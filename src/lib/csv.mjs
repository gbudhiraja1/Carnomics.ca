/** One CSV cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
function cell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** columns: [heading, (row) => value][]. Starts with a byte order mark so that Excel reads accents correctly. */
export const toCsv = (columns, rows) => '\uFEFF' + [
  columns.map(([heading]) => cell(heading)).join(','),
  ...rows.map((row) => columns.map(([, value]) => cell(value(row))).join(',')),
].join('\r\n');
