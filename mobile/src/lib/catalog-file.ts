// Keeps the taste-vector catalog on the phone, so it's downloaded once per catalog version
// (a new version has a new file name) instead of on every launch.
import { Directory, File, Paths } from 'expo-file-system';

export async function readCatalog(url: string, name: string): Promise<string> {
  const dir = new Directory(Paths.document, 'catalog');
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, name);
  if (!file.exists || !file.size) {
    // Older versions are no longer needed.
    for (const item of dir.list()) if (item instanceof File && item.name !== name) item.delete();
    const partial = new File(dir, `${name}.download`);
    if (partial.exists) partial.delete();
    await File.downloadFileAsync(url, partial);
    partial.move(file);
  }
  return file.text();
}
