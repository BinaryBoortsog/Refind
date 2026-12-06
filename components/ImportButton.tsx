import React from 'react';
import {Linking, View} from 'react-native';
import {useScreenshotImporter} from '@/hooks/useScreenshotImporter';
import {AccentButton, InlineBanner} from '@/components/ui';
import {spacing} from '@/constants/theme';

export function ImportButton({onComplete}: {onComplete?: (count: number) => void}) {
  const {busy, feedback, importFromLibrary} = useScreenshotImporter(onComplete);

  return (
    <View style={{gap: spacing.sm}}>
      <AccentButton
        label="Import screenshots"
        accessibilityHint="Choose one or more images from your photo library"
        icon="add-photo-alternate"
        loading={busy}
        disabled={busy}
        onPress={importFromLibrary}
      />
      {busy ? <InlineBanner message="Reading text and saving screenshots…" /> : null}
      {feedback ? (
        <InlineBanner
          message={feedback.message}
          tone={feedback.tone}
          actionLabel={feedback.settings ? 'Settings' : undefined}
          onAction={feedback.settings ? Linking.openSettings : undefined}
        />
      ) : null}
    </View>
  );
}
