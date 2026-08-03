import React, {useState} from 'react';
import {Linking, View} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {useAppStore} from '@/stores/useAppStore';
import {importScreenshots} from '@/services/importScreenshots';
import {remoteAnalysisConfigured, remoteScreenshotAnalyzer} from '@/services/analysis/remoteAnalyzer';
import {deleteLocalScreenshotFile} from '@/services/localData';
import {AccentButton, InlineBanner} from '@/components/ui';
import {spacing} from '@/constants/theme';

type Feedback = {message: string; tone: 'error' | 'warning' | 'success'; settings?: boolean};

export function ImportButton({onComplete}: {onComplete?: (count: number) => void}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const add = useAppStore(state => state.addScreenshots);
  const existing = useAppStore(state => state.screenshots);
  const cloud = useAppStore(state => state.settings.cloudAnalysisEnabled);

  const go = async () => {
    setFeedback(undefined);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFeedback({message: 'Allow photo access to choose screenshots.', tone: 'warning', settings: !permission.canAskAgain});
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.85});
    if (result.canceled) return;
    setBusy(true);
    try {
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
        {analyzer: cloud && remoteAnalysisConfigured ? remoteScreenshotAnalyzer : undefined},
      );
      const committed = add(response.imported);
      const committedIds = new Set(committed.map(item => item.id));
      const commitDuplicates = response.imported.filter(item => !committedIds.has(item.id));
      await Promise.all(commitDuplicates.map(item => deleteLocalScreenshotFile(item.imageUri)));
      const details = [`${committed.length} added to Inbox.`];
      if (cloud && !remoteAnalysisConfigured) details.push('Cloud analysis is unavailable, so local suggestions were used.');
      if (response.analysisFallbacks.length) details.push(`Cloud analysis failed for ${response.analysisFallbacks.length} screenshot${response.analysisFallbacks.length === 1 ? '' : 's'}: ${response.analysisFallbacks[0]}`);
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
  };

  return (
    <View style={{gap: spacing.sm}}>
      <AccentButton label="Import screenshots" accessibilityHint="Choose one or more images from your photo library" icon="add-photo-alternate" loading={busy} disabled={busy} onPress={go} />
      {busy ? <InlineBanner message="Copying and organizing your selected screenshots…" /> : null}
      {feedback ? <InlineBanner message={feedback.message} tone={feedback.tone} actionLabel={feedback.settings ? 'Settings' : undefined} onAction={feedback.settings ? Linking.openSettings : undefined} /> : null}
    </View>
  );
}
