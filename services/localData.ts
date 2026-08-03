import * as FileSystem from 'expo-file-system';

const screenshotDirectory = () => FileSystem.documentDirectory ? `${FileSystem.documentDirectory}refind/screenshots/` : undefined;

export async function deleteLocalScreenshotFile(uri?: string) {
  const directory = screenshotDirectory();
  if (!uri || !directory || !uri.startsWith(directory)) return;
  try {
    await FileSystem.deleteAsync(uri, {idempotent: true});
  } catch {
    // State deletion should still succeed when a file is already missing.
  }
}

export async function clearLocalScreenshotFiles() {
  const directory = screenshotDirectory();
  if (!directory) return;
  try {
    await FileSystem.deleteAsync(directory, {idempotent: true});
  } catch {
    // Resetting metadata remains useful even if local cleanup is unavailable.
  }
}
