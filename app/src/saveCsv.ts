// Native side of the CSV-save seam (web sibling: saveCsv.web.ts).
// A phone has no Downloads to drop a file in: the CSV is written to the app's
// cache and handed to the share sheet, which saves it to Files or Drive, mails
// it, or opens it in a spreadsheet.
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

/**
 * expo-sharing keeps ONE share at a time and rejects a second with this code
 * while the first sheet is up (Kanban's openAttachment.ts has the detail).
 */
const SHARING_BUSY = 'ERR_SHARING_IN_PROGRESS';

export async function saveCsv(filename: string, csv: string): Promise<string> {
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(csv);
  try {
    await shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: filename });
  } catch (e) {
    if ((e as { code?: unknown }).code === SHARING_BUSY) {
      throw new Error('Another file is still being shared. Finish with it, then try again.', { cause: e });
    }
    throw e;
  }
  return '';
}
