import React, {useEffect, useMemo, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useRouter} from 'expo-router';
import {clearIncomingShare, incomingShareInputs, subscribeToIncomingShare} from '@/services/sharing/incomingShare';
import {screenshotAnalyzer} from '@/services/analysis/mockAnalyzer';
import {importScreenshots, ScreenshotImportInput} from '@/services/importScreenshots';
import {deleteLocalScreenshotFile} from '@/services/localData';
import {useAppStore} from '@/stores/useAppStore';
import {AppHeader, AppIcon, AppScreen, CollectionChip, InlineBanner, PrimaryButton, SecondaryButton, ThemedText} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {ScreenshotAnalysisResult, ScreenshotSource} from '@/types';
import {isCollectionArchived} from '@/utils/folders';

type Preview = {
  input: ScreenshotImportInput;
  analysis: ScreenshotAnalysisResult;
  title: string;
  tags: string[];
  source: ScreenshotSource;
};

export default function HandleShare() {
  const router = useRouter();
  const add = useAppStore(state => state.addScreenshots);
  const assignMany = useAppStore(state => state.assignScreenshotsToCollection);
  const existing = useAppStore(state => state.screenshots);
  const collections = useAppStore(state => state.collections);
  const {colors} = useAppTheme();
  const [inputs, setInputs] = useState(incomingShareInputs());
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string>();
  const [message, setMessage] = useState<{text: string; tone: 'warning' | 'error' | 'success'}>();
  const [duplicates, setDuplicates] = useState<ScreenshotImportInput[]>([]);

  useEffect(() => subscribeToIncomingShare(() => setInputs(incomingShareInputs())), []);
  const valid = useMemo(
    () => inputs.filter(input => input.mimeType?.startsWith('image/') || /\.(png|jpe?g|webp|heic|gif)(?:$|[?#])/i.test(input.uri)),
    [inputs],
  );
  const activeFolders = useMemo(() => collections.filter(item => !isCollectionArchived(item)), [collections]);

  useEffect(() => {
    let active = true;
    if (!valid.length) { setPreviews([]); return; }
    setAnalyzing(true);
    Promise.all(valid.map(async input => {
      const analysis = await screenshotAnalyzer.analyze(input.uri, {mimeType: input.mimeType, fileName: input.fileName});
      return {input, analysis, title: analysis.suggestedTitle, tags: analysis.suggestedTags, source: analysis.suggestedSource};
    })).then(items => {
      if (!active) return;
      setPreviews(items);
      if (!selectedFolderId && items[0]?.analysis.suggestedFolderId) {
        setSelectedFolderId(items[0].analysis.suggestedFolderId);
      }
    }).finally(() => { if (active) setAnalyzing(false); });
    return () => { active = false; };
  }, [valid]);

  const close = () => { clearIncomingShare(); router.replace('/(tabs)/inbox'); };

  const save = async (importAnyway = false) => {
    const batch = importAnyway ? duplicates : valid;
    if (!batch.length) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const analyses = new Map(previews.map(preview => [preview.input.uri, preview.analysis]));
      const result = await importScreenshots(batch, existing, {duplicateStrategy: importAnyway ? 'import-anyway' : 'skip', analyses});
      const committed = add(result.imported, {allowDuplicates: importAnyway});
      const committedIds = new Set(committed.map(item => item.id));
      const commitDuplicates = result.imported.filter(item => !committedIds.has(item.id));
      await Promise.all(commitDuplicates.map(item => deleteLocalScreenshotFile(item.imageUri)));
      if (selectedFolderId && committed.length) {
        assignMany(committed.map(item => item.id), selectedFolderId, {organize: true});
      }
      const duplicateCount = result.duplicates.length + commitDuplicates.length;
      if (duplicateCount && !importAnyway) {
        setDuplicates(result.duplicates);
        setMessage({text: `${committed.length} saved. ${duplicateCount} may already be in ReFind.`, tone: 'warning'});
      } else if (result.failures.length) {
        setMessage({text: `${committed.length} saved. ${result.failures.length} could not be imported.`, tone: 'warning'});
      } else {
        clearIncomingShare();
        router.replace(selectedFolderId ? '/(tabs)' : '/(tabs)/inbox');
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
      <AppHeader
        title="Save to ReFind"
        subtitle={valid.length === 1 ? 'Choose a folder or save to Inbox.' : `${valid.length} screenshots ready.`}
        action={<Pressable accessibilityRole="button" accessibilityLabel="Cancel sharing" onPress={close} style={styles.cancelButton}><ThemedText style={styles.cancelLabel}>Cancel</ThemedText></Pressable>}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.review}>
        {valid.length === 1 ? (
          <Image accessibilityLabel="Shared screenshot preview" source={{uri: valid[0].uri}} resizeMode="contain" style={[styles.hero, {backgroundColor: colors.imagePlaceholder, borderColor: colors.border}]} />
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.previewStrip}>
            {valid.map((input, index) => (
              <View key={`${input.uri}-${index}`}>
                <Image accessibilityLabel={`Shared screenshot ${index + 1}`} source={{uri: input.uri}} style={[styles.stackedPreview, {backgroundColor: colors.imagePlaceholder}]} />
                <View style={[styles.countPill, {backgroundColor: colors.overlay}]}><ThemedText style={styles.countText}>{index + 1}</ThemedText></View>
              </View>
            ))}
          </ScrollView>
        )}

        {analyzing ? <InlineBanner message="Reading text on device…" /> : first ? (
          <View style={[styles.suggestion, {backgroundColor: colors.surface, borderColor: colors.border}]}>
            <ThemedText style={styles.suggestedTitle}>{first.title}</ThemedText>
            {first.analysis.extractedText ? (
              <ThemedText tone="secondary" numberOfLines={3} style={typography.supporting}>{first.analysis.extractedText}</ThemedText>
            ) : null}
          </View>
        ) : null}

        <View style={styles.folderSection}>
          <ThemedText tone="muted" style={typography.label}>ADD TO FOLDER (OPTIONAL)</ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {activeFolders.map(folder => (
              <CollectionChip
                key={folder.id}
                collection={folder}
                selected={selectedFolderId === folder.id}
                onPress={() => setSelectedFolderId(current => current === folder.id ? undefined : folder.id)}
              />
            ))}
          </ScrollView>
        </View>

        {message ? <InlineBanner message={message.text} tone={message.tone} /> : null}
      </ScrollView>

      <View style={[styles.actions, {borderTopColor: colors.divider, backgroundColor: colors.background}]}>
        {duplicates.length ? <SecondaryButton label="Import duplicate anyway" icon="content-copy" disabled={busy} onPress={() => save(true)} /> : null}
        <PrimaryButton
          label={selectedFolderId ? 'Save to folder' : 'Save to Inbox'}
          icon={selectedFolderId ? 'folder' : 'inbox'}
          loading={busy}
          disabled={busy || analyzing || !valid.length}
          onPress={() => save()}
        />
      </View>
    </AppScreen>
  );
}

function EmptyShare({onClose}: {onClose: () => void}) {
  return (
    <View style={styles.emptyShare}>
      <AppIcon name="image-not-supported" size={40} />
      <ThemedText accessibilityRole="header" style={typography.screenTitle}>No image received</ThemedText>
      <ThemedText tone="secondary" style={[typography.body, styles.centerText]}>Try sharing a JPEG, PNG, or WebP screenshot again.</ThemedText>
      <PrimaryButton label="Go to Home" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0},
  center: {flex: 1, justifyContent: 'center'},
  cancelButton: {minHeight: 48, minWidth: 58, alignItems: 'center', justifyContent: 'center'},
  cancelLabel: {fontSize: 14, fontWeight: '800'},
  review: {gap: spacing.md, paddingBottom: spacing.md},
  hero: {width: '100%', height: 320, borderRadius: radii.lg, borderWidth: 1},
  previewStrip: {gap: spacing.sm, paddingRight: spacing.md},
  stackedPreview: {width: 170, height: 240, borderRadius: radii.lg},
  countPill: {position: 'absolute', top: 8, right: 8, minWidth: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center'},
  countText: {color: '#FFFFFF', fontWeight: '800'},
  suggestion: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.xs},
  suggestedTitle: {fontSize: 17, lineHeight: 23, fontWeight: '800'},
  folderSection: {gap: spacing.xs},
  actions: {borderTopWidth: 1, marginHorizontal: -spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs},
  emptyShare: {alignItems: 'center', gap: spacing.md},
  centerText: {textAlign: 'center'},
});
