// Native side of the CSV-save seam (web sibling: saveCsv.web.ts).
// The phone apps have no file picker wired in; managers download from the
// website. A clear message rather than a silent no-op.
export const CAN_SAVE_CSV = false;

export async function saveCsv(_filename: string, _csv: string): Promise<string> {
  return 'Downloads are on the website. Open the site on a computer to download.';
}
