import {useCallback, useState} from 'react';
import * as ImagePicker from 'expo-image-picker';
import {useAppStore} from '@/stores/useAppStore';
import {importScreenshots} from '@/services/importScreenshots';
import {deleteLocalScreenshotFile} from '@/services/localData';

export type ImportFeedback = {
  message: string;
  tone: 'error' | 'warning' | 'success';
  settings?: boolean;
};

export function useScreenshotImporter(onComplete?: (count: number) => void) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ImportFeedback>();
  const add = useAppStore(state => state.addScreenshots);

  const importFromLibrary = useCallback(async () => {
    if (busy) return;
    setFeedback(undefined);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFeedback({message: 'Allow photo access to choose screenshots.', tone: 'warning', settings: !permission.canAskAgain});
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.85,
    });
    if (result.canceled) return;
    setBusy(true);
    try {
      const existing = useAppStore.getState().screenshots;
      const response = await importScreenshots(
        result.assets.map(asset => ({
          uri: asset.uri,
          origin: 'photo-library' as const,
          fileName: asset.fileName || undefined,
          mimeType: asset.mimeType,
          width: asset.width,
          height: asset.height,
          assetId: asset.assetId,
        })),
        existing,
      );
      const committed = add(response.imported);
      const committedIds = new Set(committed.map(item => item.id));
      const commitDuplicates = response.imported.filter(item => !committedIds.has(item.id));
      await Promise.all(commitDuplicates.map(item => deleteLocalScreenshotFile(item.imageUri)));
      const details = [`${committed.length} added to Inbox.`];
      const duplicateCount = response.duplicates.length + commitDuplicates.length;
      if (duplicateCount) details.push(`${duplicateCount} duplicate skipped.`);
      if (response.failures.length) details.push(`${response.failures.length} could not be imported.`);
      setFeedback({message: details.join(' '), tone: response.failures.length ? 'warning' : 'success'});
      onComplete?.(committed.length);
    } catch {
      setFeedback({message: 'Couldn’t import those images. Nothing was removed—please try again.', tone: 'error'});
    } finally {
      setBusy(false);
    }
  }, [busy, add, onComplete]);

  return {busy, feedback, clearFeedback: () => setFeedback(undefined), importFromLibrary};
}
