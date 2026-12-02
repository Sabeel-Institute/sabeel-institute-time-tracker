// Native side of the print seam (web sibling: printStatement.web.ts).
export const CAN_PRINT = false;

export interface StatementData {
  displayName: string;
  totalLabel: string;
  generatedOn: string;
  rows: { activityName: string; hours: string }[];
}

export interface TableData {
  title: string;
  subtitle: string;
  head: string[];
  rows: string[][];
  foot: string[];
  note: string;
}

const ON_THE_WEBSITE = 'Printing is available on the website. Open the site on a computer to print or save a PDF.';

export function printStatement(_data: StatementData): string {
  return ON_THE_WEBSITE;
}

export function printTable(_data: TableData): string {
  return ON_THE_WEBSITE;
}
