import React, {useMemo, useState} from 'react';
import {FlatList, Pressable, StyleSheet, TextInput, View} from 'react-native';
import {useRouter} from 'expo-router';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  Badge,
  BottomActionSheet,
  EmptyState,
  IconButton,
  InlineBanner,
  PrimaryButton,
  SecondaryButton,
  ScreenshotThumbnail,
  ThemedText,
} from '@/components/ui';
import {componentHeights, radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useAppStore} from '@/stores/useAppStore';
import {ScreenshotItem, SuggestedCollection} from '@/types';

export default function SuggestedCollectionsScreen() {
  const router = useRouter();
  const {colors} = useAppTheme();
  const suggestions = useAppStore(state => state.suggestedCollections);
  const screenshots = useAppStore(state => state.screenshots);
  const acceptSuggestion = useAppStore(state => state.acceptCollectionSuggestion);
  const renameAndAccept = useAppStore(state => state.renameAndAcceptCollectionSuggestion);
  const dismissSuggestion = useAppStore(state => state.dismissCollectionSuggestion);
  const snoozeSuggestion = useAppStore(state => state.snoozeCollectionSuggestion);
  const generateSuggestions = useAppStore(state => state.generateCollectionSuggestions);
  const generating = useAppStore(state => state.collectionSuggestionGenerating);
  const settings = useAppStore(state => state.settings);

  const [renameTarget, setRenameTarget] = useState<SuggestedCollection>();
  const [previewTarget, setPreviewTarget] = useState<SuggestedCollection>();
  const [renamedValue, setRenamedValue] = useState('');
  const [renameError, setRenameError] = useState('');
  const [notice, setNotice] = useState<{message: string; tone: 'success' | 'warning' | 'error'}>();

  const refresh = async () => {
    if (generating || !settings.smartCollectionsEnabled) return;
    await generateSuggestions({force: true});
    const issue = useAppStore.getState().collectionSuggestionError;
    setNotice(issue
      ? {message: issue, tone: 'warning'}
      : {message: 'Collection suggestions refreshed.', tone: 'success'});
  };

  const pending = useMemo(() => suggestions
    .filter(() => settings.smartCollectionsEnabled)
    .filter(suggestion => suggestion.status === 'pending')
    .sort((a, b) => b.confidence - a.confidence || b.evidenceCount - a.evidenceCount || b.createdAt.localeCompare(a.createdAt)), [suggestions, settings.smartCollectionsEnabled]);

  const screenshotMap = useMemo(() => new Map(screenshots.map(item => [item.id, item])), [screenshots]);
  const hasReviewedSuggestions = settings.smartCollectionsEnabled && suggestions.some(suggestion => ['accepted', 'renamed', 'dismissed', 'snoozed'].includes(suggestion.status));

  const create = (suggestion: SuggestedCollection) => {
    const collection = acceptSuggestion(suggestion.id);
    setNotice(collection
      ? {message: `Created “${collection.name}”.`, tone: 'success'}
      : {message: 'That suggestion could not be created. Review your existing collections and try again.', tone: 'error'});
  };

  const openRename = (suggestion: SuggestedCollection) => {
    setRenameTarget(suggestion);
    setRenamedValue(suggestion.proposedName);
    setRenameError('');
  };

  const saveRenamedSuggestion = () => {
    const cleanName = renamedValue.trim();
    if (!cleanName) {
      setRenameError('Enter a collection name.');
      return;
    }
    if (cleanName.length > 60) {
      setRenameError('Use 60 characters or fewer.');
      return;
    }
    if (!renameTarget) return;
    const collection = renameAndAccept(renameTarget.id, cleanName);
    if (!collection) {
      setRenameError('That name could not be used. Try a more distinct collection name.');
      return;
    }
    setRenameTarget(undefined);
    setNotice({message: `Created “${collection.name}”. ReFind will remember your preferred wording.`, tone: 'success'});
  };

  const previewScreenshots = previewTarget?.screenshotIds.map(id => screenshotMap.get(id)).filter((item): item is ScreenshotItem => Boolean(item)) ?? [];

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <View style={styles.topRow}>
        <IconButton icon="arrow-back" label="Back to collections" onPress={() => router.back()} />
        <View style={styles.flex}><AppHeader title="Suggested collections" subtitle={`${pending.length} to review`} action={settings.smartCollectionsEnabled ? <IconButton icon="refresh" label={generating ? 'Refreshing collection suggestions' : 'Refresh collection suggestions'} onPress={refresh} /> : undefined} /></View>
      </View>

      {notice ? <InlineBanner message={notice.message} tone={notice.tone} actionLabel="Dismiss" onAction={() => setNotice(undefined)} /> : null}
      {!settings.smartCollectionsEnabled ? <InlineBanner message="Smart Collection suggestions are off. You can turn them on in Settings." tone="warning" /> : null}
      {generating ? <InlineBanner message="Looking for useful repeated themes…" /> : null}

      <View style={[styles.explanation, {backgroundColor: colors.surfaceMuted}]}>
        <AppIcon name={settings.cloudCollectionSuggestionsEnabled && settings.cloudAnalysisEnabled ? 'cloud-queue' : 'phonelink-lock'} />
        <ThemedText tone="secondary" style={[typography.supporting, styles.flex]}>{settings.cloudCollectionSuggestionsEnabled && settings.cloudAnalysisEnabled
          ? 'Cloud suggestions may send selected screenshot metadata through your configured analysis service. Images are not sent only for collection grouping.'
          : 'Local suggestions use stored screenshot metadata and your organization choices. They stay on this device.'} Nothing is created until you choose Create.</ThemedText>
      </View>

      <FlatList
        data={pending}
        keyExtractor={suggestion => suggestion.id}
        contentContainerStyle={[styles.list, !pending.length && styles.emptyList]}
        showsVerticalScrollIndicator={false}
        renderItem={({item}) => {
          const included = item.screenshotIds.map(id => screenshotMap.get(id)).filter((shot): shot is ScreenshotItem => Boolean(shot));
          return (
            <SuggestionCard
              suggestion={item}
              screenshots={included}
              onCreate={() => create(item)}
              onRename={() => openRename(item)}
              onDismiss={() => {dismissSuggestion(item.id); setNotice({message: `Dismissed “${item.proposedName}”. ReFind will not suggest it again soon.`, tone: 'success'});}}
              onSnooze={() => {snoozeSuggestion(item.id); setNotice({message: `Set “${item.proposedName}” aside for now.`, tone: 'success'});}}
              onPreview={() => setPreviewTarget(item)}
            />
          );
        }}
        ListEmptyComponent={hasReviewedSuggestions
          ? <EmptyState icon="task-alt" title="You’re all caught up" body="New suggestions will appear as your screenshot library changes." actionLabel="Back to collections" onAction={() => router.back()} />
          : <EmptyState icon="lightbulb-outline" title="No new collection suggestions" body="ReFind needs more related screenshots before it can suggest a useful collection." actionLabel="Create one yourself" onAction={() => router.replace('/collections')} />}
      />

      <BottomActionSheet visible={Boolean(renameTarget)} title="Rename and create" onClose={() => setRenameTarget(undefined)}>
        <ThemedText tone="secondary" style={typography.body}>Choose the name that feels natural to you. ReFind will use that wording to improve future suggestions.</ThemedText>
        <View style={styles.fieldBlock}>
          <ThemedText style={styles.fieldLabel}>Collection name</ThemedText>
          <TextInput
            autoFocus
            accessibilityLabel="New collection name"
            value={renamedValue}
            onChangeText={value => {setRenamedValue(value); setRenameError('');}}
            maxLength={61}
            returnKeyType="done"
            onSubmitEditing={saveRenamedSuggestion}
            style={[styles.nameInput, {backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary}]}
          />
          {renameError ? <ThemedText accessibilityRole="alert" tone="danger" style={typography.supporting}>{renameError}</ThemedText> : null}
        </View>
        <PrimaryButton label="Create collection" icon="create-new-folder" onPress={saveRenamedSuggestion} />
        <SecondaryButton label="Cancel" onPress={() => setRenameTarget(undefined)} />
      </BottomActionSheet>

      <BottomActionSheet visible={Boolean(previewTarget)} title={previewTarget?.proposedName ?? 'Included screenshots'} onClose={() => setPreviewTarget(undefined)}>
        <ThemedText tone="secondary" style={typography.body}>{previewScreenshots.length} of {previewTarget?.screenshotIds.length ?? 0} screenshots are currently available.</ThemedText>
        {previewScreenshots.map(item => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.title}`}
            onPress={() => {setPreviewTarget(undefined); router.push(`/screenshot/${item.id}`);}}
            style={({pressed}) => [styles.previewRow, pressed && styles.pressed]}
          >
            <ScreenshotThumbnail item={item} style={styles.previewImage} />
            <View style={styles.flex}>
              <ThemedText numberOfLines={2} style={typography.cardTitle}>{item.title}</ThemedText>
              <ThemedText tone="secondary" numberOfLines={1} style={typography.supporting}>{item.tags.join(' · ') || 'No tags'}</ThemedText>
            </View>
            <AppIcon name="chevron-right" />
          </Pressable>
        ))}
        {!previewScreenshots.length ? <EmptyState icon="broken-image" title="Screenshots unavailable" body="The suggestion can still be dismissed or reviewed later." /> : null}
        <SecondaryButton label="Close preview" onPress={() => setPreviewTarget(undefined)} />
      </BottomActionSheet>
    </AppScreen>
  );
}

function SuggestionCard({suggestion, screenshots, onCreate, onRename, onDismiss, onSnooze, onPreview}: {
  suggestion: SuggestedCollection;
  screenshots: ScreenshotItem[];
  onCreate: () => void;
  onRename: () => void;
  onDismiss: () => void;
  onSnooze: () => void;
  onPreview: () => void;
}) {
  const {colors} = useAppTheme();
  const reasons = suggestion.reasons.length ? suggestion.reasons.slice(0, 2) : [`${suggestion.evidenceCount} related screenshots share this theme.`];
  const strengthLabel = suggestion.confidence >= 0.82 ? 'Strong pattern' : suggestion.confidence >= 0.68 ? 'Related pattern' : 'Possible pattern';
  return (
    <View accessibilityLabel={`Suggested collection ${suggestion.proposedName}. ${reasons.join(' ')}`} style={[styles.card, {backgroundColor: colors.surface, borderColor: colors.border}]}>
      <View style={styles.cardHeader}>
        <View style={[styles.ideaIcon, {backgroundColor: colors.primaryContainer}]}><AppIcon name="auto-awesome" color={colors.primary} /></View>
        <View style={styles.flex}>
          <ThemedText tone="muted" style={styles.eyebrow}>SUGGESTED COLLECTION</ThemedText>
          <ThemedText accessibilityRole="header" style={typography.sectionTitle}>{suggestion.proposedName}</ThemedText>
        </View>
        <Badge text={strengthLabel} />
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${suggestion.screenshotIds.length} screenshots in ${suggestion.proposedName}`} onPress={onPreview} style={({pressed}) => [styles.previewPanel, {backgroundColor: colors.surfaceMuted}, pressed && styles.pressed]}>
        <View style={styles.previewStrip}>
          {screenshots.slice(0, 4).map(item => <ScreenshotThumbnail key={item.id} item={item} style={styles.stripImage} />)}
          {!screenshots.length ? <View style={[styles.previewPlaceholder, {backgroundColor: colors.primaryContainer}]}><AppIcon name="photo-library" color={colors.primary} /></View> : null}
        </View>
        <View style={styles.previewLabelRow}>
          <ThemedText style={styles.previewLabel}>{suggestion.screenshotIds.length} {suggestion.screenshotIds.length === 1 ? 'screenshot' : 'screenshots'}</ThemedText>
          <ThemedText style={[styles.inspectLabel, {color: colors.primary}]}>Inspect included screenshots</ThemedText>
          <AppIcon name="chevron-right" size={18} color={colors.primary} />
        </View>
      </Pressable>

      <View style={styles.reasonList}>
        {reasons.map((reason, index) => (
          <View key={`${reason}-${index}`} style={styles.reasonRow}>
            <AppIcon name="lightbulb-outline" size={19} color={colors.warning} />
            <ThemedText tone="secondary" style={[typography.body, styles.flex]}>{reason}</ThemedText>
          </View>
        ))}
      </View>

      {suggestion.keywords.length ? (
        <View style={styles.keywords}>
          {suggestion.keywords.slice(0, 5).map(keyword => <View key={keyword} style={[styles.keyword, {backgroundColor: colors.surfaceMuted}]}><ThemedText tone="secondary" style={styles.keywordLabel}>{keyword}</ThemedText></View>)}
        </View>
      ) : null}

      <View style={styles.primaryActions}>
        <PrimaryButton label="Create" icon="add" onPress={onCreate} style={styles.halfButton} />
        <SecondaryButton label="Rename" icon="edit" onPress={onRename} style={styles.halfButton} />
      </View>
      <View style={styles.secondaryActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Dismiss ${suggestion.proposedName}`} onPress={onDismiss} style={({pressed}) => [styles.textButton, pressed && styles.pressed]}><ThemedText style={styles.textButtonLabel}>Dismiss</ThemedText></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Review ${suggestion.proposedName} later`} onPress={onSnooze} style={({pressed}) => [styles.textButton, pressed && styles.pressed]}><AppIcon name="schedule" size={18} /><ThemedText style={styles.textButtonLabel}>Not now</ThemedText></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0},
  flex: {flex: 1},
  topRow: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs},
  explanation: {borderRadius: radii.md, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  list: {gap: spacing.md, paddingBottom: spacing.xl},
  emptyList: {flexGrow: 1, justifyContent: 'center'},
  card: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm},
  cardHeader: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  ideaIcon: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
  eyebrow: {fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 0.8},
  previewPanel: {borderRadius: radii.md, overflow: 'hidden'},
  previewStrip: {height: 112, flexDirection: 'row', gap: 2},
  stripImage: {flex: 1, height: 112},
  previewPlaceholder: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  previewLabelRow: {minHeight: 48, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  previewLabel: {fontSize: 13, fontWeight: '800'},
  inspectLabel: {flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '800'},
  reasonList: {gap: spacing.xs},
  reasonRow: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs},
  keywords: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs},
  keyword: {minHeight: 32, borderRadius: radii.pill, paddingHorizontal: spacing.sm, justifyContent: 'center'},
  keywordLabel: {fontSize: 12, fontWeight: '700'},
  primaryActions: {flexDirection: 'row', gap: spacing.sm},
  halfButton: {flex: 1},
  secondaryActions: {minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xs},
  textButton: {minHeight: 48, paddingHorizontal: spacing.sm, borderRadius: radii.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs},
  textButtonLabel: {fontSize: 14, fontWeight: '800'},
  fieldBlock: {gap: spacing.xs},
  fieldLabel: {...typography.label, textTransform: 'uppercase', letterSpacing: 0.7},
  nameInput: {minHeight: componentHeights.input, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, fontSize: 16},
  previewRow: {minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  previewImage: {width: 64, height: 80, borderRadius: radii.sm},
  pressed: {opacity: 0.68},
});
