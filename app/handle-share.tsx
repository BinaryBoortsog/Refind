import React, {useEffect, useMemo, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {router} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {clearIncomingShare, incomingShareInputs, subscribeToIncomingShare} from '@/services/sharing/incomingShare';
import {importScreenshots, ScreenshotImportInput} from '@/services/importScreenshots';
import {screenshotAnalyzer} from '@/services/analysis/mockAnalyzer';
import {remoteAnalysisConfigured, remoteScreenshotAnalyzer} from '@/services/analysis/remoteAnalyzer';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  BottomActionSheet,
  InlineBanner,
  PrimaryButton,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {ScreenshotAnalysisResult} from '@/types';
import {deleteLocalScreenshotFile} from '@/services/localData';

type Preview = {input: ScreenshotImportInput; analysis: ScreenshotAnalysisResult; title: string; tags: string[]; source: string; action?: string; cloudFallback?: boolean};

export default function HandleShare() {
  const add = useAppStore(state => state.addScreenshots);
  const existing = useAppStore(state => state.screenshots);
  const cloudEnabled = useAppStore(state => state.settings.cloudAnalysisEnabled);
  const {colors} = useAppTheme();
  const [inputs, setInputs] = useState(incomingShareInputs());
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [message, setMessage] = useState<{text: string; tone: 'warning' | 'error' | 'success'}>();
  const [duplicates, setDuplicates] = useState<ScreenshotImportInput[]>([]);
  const [reviewAll, setReviewAll] = useState(false);
  const analyzer = cloudEnabled && remoteAnalysisConfigured ? remoteScreenshotAnalyzer : screenshotAnalyzer;

  useEffect(() => subscribeToIncomingShare(() => setInputs(incomingShareInputs())), []);
  const valid = useMemo(() => inputs.filter(input => input.mimeType?.startsWith('image/') || /\.(png|jpe?g|webp|heic|gif)(?:$|[?#])/i.test(input.uri)), [inputs]);

  useEffect(() => {
    let active = true;
    if (!valid.length) { setPreviews([]); return; }
    setAnalyzing(true);
    Promise.all(valid.map(async input => {
      try {
        const analysis = await analyzer.analyze(input.uri, {mimeType: input.mimeType, fileName: input.fileName});
        return {input, analysis, title: analysis.suggestedTitle, tags: analysis.suggestedTags, source: analysis.suggestedSource, action: analysis.suggestedAction};
      } catch {
        const analysis = await screenshotAnalyzer.analyze(input.uri, {mimeType: input.mimeType, fileName: input.fileName});
        return {input, analysis, title: analysis.suggestedTitle, tags: analysis.suggestedTags, source: analysis.suggestedSource, action: analysis.suggestedAction, cloudFallback: analyzer === remoteScreenshotAnalyzer};
      }
    })).then(items => { if (active) setPreviews(items); }).finally(() => { if (active) setAnalyzing(false); });
    return () => { active = false; };
  }, [valid, analyzer]);

  const close = () => { clearIncomingShare(); router.replace('/(tabs)/inbox'); };
  const save = async (importAnyway = false) => {
    const batch = importAnyway ? duplicates : valid;
    if (!batch.length) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const analyses = new Map(previews.map(preview => [preview.input.uri, preview.analysis]));
      const previewFallbackCount = previews.filter(preview => batch.includes(preview.input) && preview.cloudFallback).length;
      const result = await importScreenshots(batch, existing, {duplicateStrategy: importAnyway ? 'import-anyway' : 'skip', analyzer, analyses});
      const committed = add(result.imported, {allowDuplicates: importAnyway});
      const committedIds = new Set(committed.map(item => item.id));
      const commitDuplicates = result.imported.filter(item => !committedIds.has(item.id));
      await Promise.all(commitDuplicates.map(item => deleteLocalScreenshotFile(item.imageUri)));
      const duplicateCount = result.duplicates.length + commitDuplicates.length;
      if (duplicateCount && !importAnyway) {
        setDuplicates(result.duplicates);
        setMessage({text: `${committed.length} saved. ${duplicateCount} may already be in ReFind.`, tone: 'warning'});
      } else if (result.failures.length) {
        setMessage({text: `${committed.length} saved. ${result.failures.length} could not be imported.`, tone: 'warning'});
      } else if (previewFallbackCount || result.analysisFallbacks.length) {
        setMessage({text: `Saved locally. Cloud analysis failed for ${previewFallbackCount || result.analysisFallbacks.length} ${previewFallbackCount === 1 ? 'screenshot' : 'screenshots'}, so local suggestions were used.`, tone: 'warning'});
      } else {
        clearIncomingShare();
        router.replace('/(tabs)/inbox');
      }
    } catch {
      setMessage({text: 'Couldn’t finish saving. Your original screenshot was not changed.', tone: 'error'});
    } finally {
      setBusy(false);
    }
  };

  if (!inputs.length) {
    return <AppScreen safeBottom contentStyle={styles.center}><EmptyShare onClose={() => router.replace('/(tabs)')} /></AppScreen>;
  }

  const first = previews[0];
  return (
    <AppScreen scroll={false} safeBottom contentStyle={styles.screen}>
      <AppHeader title="Save to ReFind" subtitle={valid.length === 1 ? 'One screenshot is ready.' : `${valid.length} screenshots are ready.`} action={<Pressable accessibilityRole="button" accessibilityLabel="Cancel sharing" onPress={close} style={styles.cancelButton}><ThemedText style={styles.cancelLabel}>Cancel</ThemedText></Pressable>} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.review}>
        {valid.length === 1 ? <Image accessibilityLabel="Shared screenshot preview" source={{uri: valid[0].uri}} resizeMode="contain" style={[styles.hero, {backgroundColor: colors.imagePlaceholder, borderColor: colors.border}]} /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.previewStrip}>
            {valid.map((input, index) => <View key={`${input.uri}-${index}`}><Image accessibilityLabel={`Shared screenshot ${index + 1}`} source={{uri: input.uri}} style={[styles.stackedPreview, {backgroundColor: colors.imagePlaceholder}]} /><View style={[styles.countPill, {backgroundColor: colors.overlay}]}><ThemedText style={styles.countText}>{index + 1}</ThemedText></View></View>)}
          </ScrollView>
        )}

        {analyzing ? <InlineBanner message="Analyzing for a helpful title and searchable details…" /> : first ? (
          <View style={[styles.suggestion, {backgroundColor: colors.surface, borderColor: colors.border}]}>
            <View style={styles.suggestionHeading}><AppIcon name="auto-awesome" color={colors.primary} /><ThemedText style={typography.cardTitle}>Suggested details</ThemedText></View>
            <ThemedText style={styles.suggestedTitle}>{first.title}</ThemedText>
            <ThemedText tone="secondary" style={typography.supporting}>{first.tags.length ? first.tags.slice(0, 3).join(' · ') : 'No tags suggested'} · {first.source}</ThemedText>
            {first.action ? <ThemedText tone="secondary" style={typography.supporting}>{first.action}</ThemedText> : null}
          </View>
        ) : null}

        {valid.length > 1 ? <SecondaryButton label={reviewAll ? 'Hide individual review' : 'Review individually'} icon="view-carousel" onPress={() => setReviewAll(value => !value)} /> : null}
        {reviewAll ? previews.map((preview, index) => <View key={`${preview.input.uri}-${index}`} style={[styles.reviewRow, {borderColor: colors.border, backgroundColor: colors.surface}]}><Image source={{uri: preview.input.uri}} style={styles.reviewThumb} /><View style={styles.reviewCopy}><ThemedText numberOfLines={2} style={typography.cardTitle}>{preview.title}</ThemedText><ThemedText tone="muted" style={typography.supporting}>{preview.tags.length ? preview.tags.slice(0, 3).join(' · ') : 'No tags suggested'}</ThemedText></View><Pressable accessibilityRole="button" accessibilityLabel={`Remove screenshot ${index + 1}`} onPress={() => setInputs(current => current.filter(input => input !== preview.input))} style={styles.removeButton}><AppIcon name="close" color={colors.danger} /></Pressable></View>) : null}
        {cloudEnabled ? <InlineBanner message={previews.some(preview => preview.cloudFallback)
          ? 'Cloud analysis failed; local suggestions are shown. Saving still works.'
          : remoteAnalysisConfigured ? 'Cloud analysis is on for this save.' : 'Cloud analysis is unavailable; local suggestions will be used.'} tone={remoteAnalysisConfigured && !previews.some(preview => preview.cloudFallback) ? 'success' : 'warning'} /> : <InlineBanner message="Saved images and suggestions stay on this device." tone="success" />}
        {message ? <InlineBanner message={message.text} tone={message.tone} /> : null}
      </ScrollView>

      <View style={[styles.actions, {borderTopColor: colors.divider, backgroundColor: colors.background}]}>
        {duplicates.length ? <SecondaryButton label="Import duplicate anyway" icon="content-copy" disabled={busy} onPress={() => save(true)} /> : null}
        <PrimaryButton label={valid.length > 1 ? 'Save all to Inbox' : 'Save to Inbox'} icon="inbox" loading={busy} disabled={busy || analyzing || !valid.length} onPress={() => save()} />
        <Pressable accessibilityRole="button" accessibilityLabel="Review before saving" onPress={() => setReviewAll(true)} style={styles.reviewAction}><ThemedText style={styles.reviewActionLabel}>Review before saving</ThemedText></Pressable>
      </View>
    </AppScreen>
  );
}

function EmptyShare({onClose}: {onClose: () => void}) {
  return <View style={styles.emptyShare}><AppIcon name="image-not-supported" size={40} /><ThemedText accessibilityRole="header" style={typography.screenTitle}>No image received</ThemedText><ThemedText tone="secondary" style={[typography.body, styles.centerText]}>Try sharing a JPEG, PNG, or WebP screenshot again.</ThemedText><PrimaryButton label="Go to Home" onPress={onClose} /></View>;
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0}, center: {flex: 1, justifyContent: 'center'},
  cancelButton: {minHeight: 48, minWidth: 58, alignItems: 'center', justifyContent: 'center'}, cancelLabel: {fontSize: 14, fontWeight: '800'},
  review: {gap: spacing.md, paddingBottom: spacing.md}, hero: {width: '100%', height: 352, borderRadius: radii.lg, borderWidth: 1}, previewStrip: {gap: spacing.sm, paddingRight: spacing.md}, stackedPreview: {width: 170, height: 240, borderRadius: radii.lg}, countPill: {position: 'absolute', top: 8, right: 8, minWidth: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center'}, countText: {color: '#FFFFFF', fontWeight: '800'},
  suggestion: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.xs}, suggestionHeading: {flexDirection: 'row', gap: spacing.xs, alignItems: 'center'}, suggestedTitle: {fontSize: 18, lineHeight: 24, fontWeight: '800'},
  reviewRow: {borderWidth: 1, borderRadius: radii.md, padding: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, reviewThumb: {width: 58, height: 72, borderRadius: radii.sm}, reviewCopy: {flex: 1}, removeButton: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
  actions: {borderTopWidth: 1, marginHorizontal: -spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs}, reviewAction: {minHeight: 48, alignItems: 'center', justifyContent: 'center'}, reviewActionLabel: {fontSize: 14, fontWeight: '800'},
  emptyShare: {alignItems: 'center', gap: spacing.md}, centerText: {textAlign: 'center'},
});
