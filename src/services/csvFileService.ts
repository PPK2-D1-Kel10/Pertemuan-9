import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function pickCsv(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if ((asset.size || 0) > 500000) throw new Error('CSV maksimum 500 KB.');
  return Platform.OS === 'web' ? (asset.file ? asset.file.text() : (await fetch(asset.uri)).text()) : new File(asset.uri).text();
}
export async function downloadTemplate(kind: string, columns: string[]) {
  const content = '\uFEFF' + columns.join(',') + '\r\n';
  const name = `template-${kind}.csv`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    if (!(await Sharing.isAvailableAsync())) throw new Error('Penyimpanan melalui menu berbagi tidak tersedia.');
    const file = new File(Paths.cache, name); file.create({ overwrite: true }); file.write(content);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
  }
}
