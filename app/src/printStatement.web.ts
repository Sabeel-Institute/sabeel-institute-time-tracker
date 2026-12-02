// Web side of the print seam (native sibling: printStatement.ts).
// Opens a clean, self-contained page in a new window and prints it; the org
// can print to paper or "Save as PDF".
import { getTheme } from './theme';

export const CAN_PRINT = true;

const t = getTheme();

export interface StatementData {
  displayName: string;
  totalLabel: string;
  generatedOn: string;
  rows: { activityName: string; hours: string }[];
}

/** A table to print: the first column is text, the rest are numbers. */
export interface TableData {
  title: string;
  subtitle: string;
  head: string[];
  rows: string[][];
  foot: string[];
  note: string;
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);

function printPage(title: string, body: string, maxWidth: number): string {
  const html = `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(title)}</title>
<style>
  /* The app's own theme tokens (docs/BRAND.md): plum-raspberry headings,
     darkened-taupe support text, warm-ivory paper, muted-gold rule accents. */
  body { font-family: Georgia, serif; color: ${t.text.primary}; background: ${t.bg.canvas}; max-width: ${maxWidth}px; margin: 48px auto; padding: 0 24px; }
  h1 { color: ${t.text.accent}; font-size: 22px; margin-bottom: 4px; }
  .sub { color: ${t.text.secondary}; margin-top: 0; border-bottom: 1px solid ${t.accent.gold}; padding-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 24px; }
  th, td { text-align: left; padding: 8px 4px; border-bottom: 1px solid ${t.border.subtle}; }
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
  tfoot td { font-weight: bold; border-top: 2px solid ${t.accent.base}; border-bottom: none; }
  .foot { margin-top: 40px; color: ${t.text.secondary}; font-size: 13px; }
  @media print { body { margin: 0; } }
</style></head><body>
  <img src="/logo.png" alt="Sabeel Institute" style="width:180px;display:block;margin-bottom:16px" onerror="this.remove()">
  ${body}
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) return 'Please allow pop-ups to print.';
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
  return 'Opened the page to print.';
}

const cells = (row: string[], tag: 'td' | 'th') =>
  row.map((c, i) => `<${tag}${i > 0 ? ' class="num"' : ''}>${esc(c)}</${tag}>`).join('');

export function printTable(data: TableData): string {
  const body = `<h1>${esc(data.title)}</h1>
  <p class="sub">${esc(data.subtitle)}</p>
  <table>
    <thead><tr>${cells(data.head, 'th')}</tr></thead>
    <tbody>${data.rows.map((r) => `<tr>${cells(r, 'td')}</tr>`).join('')}</tbody>
    <tfoot><tr>${cells(data.foot, 'td')}</tr></tfoot>
  </table>
  <p class="foot">${esc(data.note)}</p>`;
  return printPage(data.title, body, Math.max(640, 160 + data.head.length * 96));
}

export function printStatement(data: StatementData): string {
  const body = `<h1>Statement of Volunteer Hours</h1>
  <p class="sub">Sabeel Institute · generated ${esc(data.generatedOn)}</p>
  <p><strong>${esc(data.displayName)}</strong></p>
  <table>
    <thead><tr><th>Activity</th><th class="num">Hours</th></tr></thead>
    <tbody>${data.rows.map((r) => `<tr><td>${esc(r.activityName)}</td><td class="num">${esc(r.hours)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${esc(data.totalLabel)}</td></tr></tfoot>
  </table>
  <p class="foot">This statement reflects hours recorded in the Sabeel Institute Time Tracker.</p>`;
  return printPage(`Volunteer hours — ${data.displayName}`, body, 640);
}
