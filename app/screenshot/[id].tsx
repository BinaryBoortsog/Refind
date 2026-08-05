import React, {useState} from 'react';
import {Alert, Linking, Pressable, StyleSheet, TextInput, View} from 'react-native';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppIcon,
  AppScreen,
  BottomActionSheet,
  CollectionChip,
  EmptyState,
  IconButton,
  InlineBanner,
  PrimaryButton,
  ScreenshotStatusBadge,
  ScreenshotThumbnail,
  SecondaryButton,
  SourceBadge,
  ThemedText,
} from '@/components/ui';
import {scheduleReminder} from '@/services/notifications';
import {automaticScreenshotCoordinator} from '@/services/automaticScreenshots/runtime';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {Collection, ScreenshotSource} from '@/types';
import {isCollectionArchived, normalizeCollectionName} from '@/services/collections/collectionSimilarity';

type Sheet = 'edit' | 'collection' | 'create-collection' | 'tags' | 'source' | 'reminder' | 'more' | undefined;

export default function Detail() {
  const {id} = useLocalSearchParams<{id: string}>();
  const item = useAppStore(state => state.screenshots.find(shot => shot.id === id));
  const collections = useAppStore(state => state.collections);
  const suggestions = useAppStore(state => state.suggestedCollections);
  const update = useAppStore(state => state.updateScreenshot);
  const assignCollection = useAppStore(state => state.assignScreenshotToCollection);
  const removeCollection = useAppStore(state => state.removeScreenshotFromCollection);
  const createCollection = useAppStore(state => state.createCollection);
  const acceptCollectionSuggestion = useAppStore(state => state.acceptCollectionSuggestion);
  const restoreCollection = useAppStore(state => state.restoreCollection);
  const addReminder = useAppStore(state => state.addReminder);
  const notificationsEnabled = useAppStore(state => state.settings.notificationsEnabled);
  const smartCollectionsEnabled = useAppStore(state => state.settings.smartCollectionsEnabled);
  const router = useRouter();
  const {colors} = useAppTheme();
  const [sheet, setSheet] = useState<Sheet>();
  const [title, setTitle] = useState(item?.title ?? '');
  const [note, setNote] = useState(item?.userNote ?? '');
  const [reason, setReason] = useState(item?.savedReason ?? '');
  const [tags, setTags] = useState(item?.tags.join(', ') ?? '');
  const [collectionName, setCollectionName] = useState('');
  const [similarCollection, setSimilarCollection] = useState<Collection>();
  const [notice, setNotice] = useState<string>();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  if (!item) {
    return <AppScreen safeBottom contentStyle={styles.missing}><EmptyState icon="broken-image" title="Screenshot not found" body="It may have been deleted or its local file is unavailable." actionLabel="Go back" onAction={handleBack} /></AppScreen>;
  }
  const collection = collections.find(row => row.id === item.collectionId);
  const pendingSuggestion = smartCollectionsEnabled ? suggestions.find(suggestion => suggestion.status === 'pending' && suggestion.screenshotIds.includes(item.id)) : undefined;
  const suggestedCollection = smartCollectionsEnabled ? collections.find(row => row.id === item.suggestedCollectionId) : undefined;
  const suggestionName = smartCollectionsEnabled ? suggestedCollection?.name || pendingSuggestion?.proposedName || item.suggestedCollectionName : undefined;
  const suggestionReason = smartCollectionsEnabled ? item.collectionSuggestionReason || pendingSuggestion?.reasons[0] : undefined;
  const saveEdits = () => { update(item.id, {title: title.trim() || item.title, userNote: note.trim() || undefined, savedReason: reason.trim() || undefined}); setSheet(undefined); };
  const saveTags = () => { update(item.id, {tags: tags.split(',').map(tag => tag.trim()).filter(Boolean)}); setSheet(undefined); };
  const saveCollection = (allowSimilar = false) => {
    const result = createCollection(collectionName, {screenshotIds: [item.id], allowSimilar});
    if (!result.collection) {
      if (result.similarCollection) setSimilarCollection(result.similarCollection);
      else setNotice('Enter a unique collection name.');
      return;
    }
    setCollectionName('');
    setSimilarCollection(undefined);
    setSheet(undefined);
  };
  const useSimilarCollection = () => {
    if (!similarCollection) return;
    if (isCollectionArchived(similarCollection)) restoreCollection(similarCollection.id);
    if (!assignCollection(item.id, similarCollection.id)) {
      setNotice('That collection could not be used. The screenshot was not changed.');
      return;
    }
    setCollectionName('');
    setSimilarCollection(undefined);
    setSheet(undefined);
  };
  const useSuggestedCollection = () => {
    const changed = suggestedCollection
      ? assignCollection(item.id, suggestedCollection.id)
      : pendingSuggestion ? Boolean(acceptCollectionSuggestion(pendingSuggestion.id)) : false;
    if (!changed) setNotice('That collection suggestion is no longer available. The screenshot was not changed.');
  };
  const setReminder = async (days: number) => {
    const at = new Date(Date.now() + days * 864e5);
    at.setHours(9, 0, 0, 0);
    const iso = at.toISOString();
    addReminder(item.id, iso);
    const scheduled = notificationsEnabled ? await scheduleReminder(iso, item.title) : false;
    setNotice(scheduled ? `Reminder set for ${at.toLocaleDateString()}.` : `Reminder saved locally for ${at.toLocaleDateString()}.`);
    setSheet(undefined);
  };
  const deleteItem = () => Alert.alert('Delete screenshot?', 'This removes the screenshot and its local ReFind copy. This cannot be undone.', [
    {text: 'Cancel'},
    {text: 'Delete', style: 'destructive', onPress: async () => { await automaticScreenshotCoordinator.deleteImportedScreenshot(item); handleBack(); }},
  ]);

  return (
    <AppScreen safeBottom contentStyle={styles.content}>
      <View style={styles.appBar}>
        <IconButton icon="arrow-back" label="Go back" onPress={handleBack} />
        <View style={styles.appBarActions}><IconButton icon={item.isFavorite ? 'star' : 'star-border'} label={item.isFavorite ? 'Remove favorite' : 'Add favorite'} selected={item.isFavorite} onPress={() => update(item.id, {isFavorite: !item.isFavorite})} /><IconButton icon="more-vert" label="More actions" onPress={() => setSheet('more')} /></View>
      </View>

      <ScreenshotThumbnail item={item} accessibilityLabel={`Full screenshot: ${item.title}`} resizeMode="contain" style={[styles.hero, {backgroundColor: colors.imagePlaceholder}]} />
      <View style={styles.titleRow}><ThemedText accessibilityRole="header" style={styles.title}>{item.title}</ThemedText><IconButton icon="edit" label="Edit title and notes" onPress={() => setSheet('edit')} /></View>
      <View style={styles.chips}><ScreenshotStatusBadge status={item.status} />{collection ? <CollectionChip collection={collection} onPress={() => setSheet('collection')} /> : <Pressable accessibilityRole="button" accessibilityLabel="No collection. Choose a collection" onPress={() => setSheet('collection')} style={[styles.noCollection, {borderColor: colors.border}]}><AppIcon name="add" size={16} /><ThemedText tone="secondary" style={styles.noCollectionLabel}>No collection</ThemedText></Pressable>}<SourceBadge source={item.source} /></View>
      {notice ? <InlineBanner message={notice} tone="success" /> : null}

      <View style={[styles.collectionCard, {backgroundColor: colors.surface, borderColor: colors.border}]}>
        <View style={styles.collectionHeading}><View><ThemedText tone="muted" style={typography.label}>COLLECTION</ThemedText><ThemedText style={typography.cardTitle}>{collection?.name || 'No collection'}</ThemedText></View><SecondaryButton label="Change" onPress={() => setSheet('collection')} style={styles.smallButton} /></View>
        {suggestionName && suggestionName !== collection?.name ? <View style={[styles.detailSuggestion, {backgroundColor: colors.primaryContainer}]}><View style={styles.suggestionRow}><AppIcon name="auto-awesome" color={colors.primary} /><View style={styles.actionCopy}><ThemedText style={typography.cardTitle}>Suggested: {suggestionName}</ThemedText>{suggestionReason ? <ThemedText tone="secondary" style={typography.supporting}>{suggestionReason}</ThemedText> : null}</View></View>{suggestedCollection || pendingSuggestion ? <SecondaryButton label="Use suggestion" icon="check" onPress={useSuggestedCollection} /> : null}</View> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Create a new collection" onPress={() => setSheet('create-collection')} style={styles.textLink}><ThemedText style={[styles.textLinkLabel, {color: colors.primary}]}>Create new collection</ThemedText></Pressable>
      </View>

      {item.suggestedAction ? (
        <View style={[styles.actionCard, {backgroundColor: colors.primaryContainer}]}>
          <View style={styles.actionCopy}><ThemedText style={styles.actionLabel}>Suggested next step</ThemedText><ThemedText style={typography.body}>{item.suggestedAction}</ThemedText></View>
          <PrimaryButton label="Complete" icon="task-alt" onPress={() => update(item.id, {status: 'organized', suggestedAction: undefined, actionCompletedAt: new Date().toISOString(), isReviewed: true})} style={styles.completeButton} />
        </View>
      ) : null}

      <InfoCard title="About this screenshot" onEdit={() => setSheet('edit')}>
        <InfoRow label="Summary" value={item.summary || 'No summary available'} />
        <InfoRow label="Why you saved it" value={item.savedReason || 'Not added'} />
        <InfoRow label="Notes" value={item.userNote || 'Not added'} />
      </InfoCard>

      <InfoCard title="Tags" onEdit={() => setSheet('tags')}>
        <ThemedText tone="secondary" style={typography.body}>{item.tags.length ? item.tags.join(' · ') : 'No tags'}</ThemedText>
      </InfoCard>

      <ProgressiveSection title="Extracted text" icon="text-snippet">
        <ThemedText tone="secondary" selectable style={typography.body}>{item.extractedText || 'No text was detected.'}</ThemedText>
      </ProgressiveSection>

      <ProgressiveSection title="Detected details" icon="manage-search">
        <InfoRow label="Place" value={item.detectedPlace || 'Not detected'} />
        <InfoRow label="Date" value={item.detectedDate || 'Not detected'} />
        <InfoRow label="Price" value={item.detectedPrice || 'Not detected'} />
      </ProgressiveSection>

      <View style={[styles.reminderCard, {backgroundColor: colors.surface, borderColor: colors.border}]}><View style={styles.reminderCopy}><AppIcon name="notifications-none" color={colors.primary} /><View><ThemedText style={typography.cardTitle}>Reminder</ThemedText><ThemedText tone="secondary" style={typography.supporting}>{item.reminderAt ? new Date(item.reminderAt).toLocaleString() : 'No reminder set'}</ThemedText></View></View><SecondaryButton label={item.reminderAt ? 'Change' : 'Add'} onPress={() => setSheet('reminder')} style={styles.smallButton} /></View>
      {item.sourceUrl ? <SecondaryButton label="Open source link" icon="open-in-new" onPress={() => Linking.openURL(item.sourceUrl!)} /> : null}

      <View style={[styles.dangerZone, {borderTopColor: colors.divider}]}><ThemedText tone="muted" style={typography.label}>MANAGE SCREENSHOT</ThemedText><SecondaryButton label="Archive screenshot" icon="archive" onPress={() => update(item.id, {status: 'archived'})} /><Pressable accessibilityRole="button" accessibilityLabel="Delete screenshot" onPress={deleteItem} style={styles.deleteButton}><AppIcon name="delete-outline" color={colors.danger} /><ThemedText tone="danger" style={styles.deleteLabel}>Delete screenshot</ThemedText></Pressable></View>

      <BottomActionSheet visible={sheet === 'edit'} title="Edit details" onClose={() => setSheet(undefined)}>
        <Field label="Title"><TextInput accessibilityLabel="Screenshot title" value={title} onChangeText={setTitle} style={[styles.input, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} /></Field>
        <Field label="Why you saved it"><TextInput accessibilityLabel="Why you saved it" multiline value={reason} onChangeText={setReason} style={[styles.input, styles.multiline, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} /></Field>
        <Field label="Notes"><TextInput accessibilityLabel="Screenshot notes" multiline value={note} onChangeText={setNote} style={[styles.input, styles.multiline, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} /></Field>
        <PrimaryButton label="Save changes" onPress={saveEdits} />
      </BottomActionSheet>

      <BottomActionSheet visible={sheet === 'collection'} title="Choose collection" onClose={() => setSheet(undefined)}>
        {collections.filter(row => !isCollectionArchived(row)).sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name)).map(row => <CollectionChip key={row.id} collection={row} selected={row.id === item.collectionId} onPress={() => {
          if (assignCollection(item.id, row.id)) setSheet(undefined);
          else setNotice('That collection is no longer available. The screenshot was not changed.');
        }} />)}
        <SecondaryButton label="Create new collection" icon="create-new-folder" onPress={() => setSheet('create-collection')} />
        {item.collectionId ? <SecondaryButton label="Remove from collection" icon="link-off" onPress={() => {removeCollection(item.id); setSheet(undefined);}} /> : null}
      </BottomActionSheet>
      <BottomActionSheet visible={sheet === 'create-collection'} title="Create collection" onClose={() => {setSheet(undefined); setSimilarCollection(undefined);}}><Field label="Collection name"><TextInput accessibilityLabel="New collection name" value={collectionName} maxLength={60} onChangeText={value => {setCollectionName(value); setSimilarCollection(undefined);}} style={[styles.input, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} /></Field>{similarCollection ? <InlineBanner message={`A similar collection already exists: ${similarCollection.name}`} tone="warning" /> : null}{similarCollection ? <><PrimaryButton label={isCollectionArchived(similarCollection) ? 'Restore and use' : 'Use existing'} onPress={useSimilarCollection} />{normalizeCollectionName(similarCollection.name) !== normalizeCollectionName(collectionName) ? <SecondaryButton label="Create anyway" onPress={() => saveCollection(true)} /> : null}<SecondaryButton label="Cancel" onPress={() => {setSheet(undefined); setSimilarCollection(undefined);}} /></> : <PrimaryButton label="Save collection" disabled={!collectionName.trim()} onPress={() => saveCollection()} />}</BottomActionSheet>
      <BottomActionSheet visible={sheet === 'tags'} title="Edit tags" onClose={() => setSheet(undefined)}><Field label="Separate tags with commas"><TextInput accessibilityLabel="Screenshot tags" value={tags} onChangeText={setTags} style={[styles.input, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} /></Field><PrimaryButton label="Save tags" onPress={saveTags} /></BottomActionSheet>
      <BottomActionSheet visible={sheet === 'source'} title="Choose source" onClose={() => setSheet(undefined)}>{(['instagram', 'tiktok', 'youtube', 'browser', 'messages', 'maps', 'shopping', 'other', 'unknown'] as ScreenshotSource[]).map(source => <SheetOption key={source} label={source} selected={item.source === source} onPress={() => {update(item.id, {source}); setSheet(undefined);}} />)}</BottomActionSheet>
      <BottomActionSheet visible={sheet === 'reminder'} title="Set reminder" onClose={() => setSheet(undefined)}><SheetOption label="Tomorrow morning" onPress={() => setReminder(1)} /><SheetOption label="In one week" onPress={() => setReminder(7)} /><SheetOption label="In one month" onPress={() => setReminder(30)} /></BottomActionSheet>
      <BottomActionSheet visible={sheet === 'more'} title="Screenshot actions" onClose={() => setSheet(undefined)}><SecondaryButton label="Change source" icon="link" onPress={() => setSheet('source')} />{item.status === 'needs-action' ? <SecondaryButton label="Mark organized" icon="check-circle-outline" onPress={() => {update(item.id, {status: 'organized'}); setSheet(undefined);}} /> : <SecondaryButton label="Mark as Needs Action" icon="priority-high" onPress={() => {update(item.id, {status: 'needs-action'}); setSheet(undefined);}} />}<SecondaryButton label="Archive" icon="archive" onPress={() => {update(item.id, {status: 'archived'}); setSheet(undefined);}} /><SecondaryButton label="Delete" icon="delete-outline" onPress={() => {setSheet(undefined); deleteItem();}} /></BottomActionSheet>
    </AppScreen>
  );
}

function InfoCard({title, onEdit, children}: React.PropsWithChildren<{title: string; onEdit?: () => void}>) {
  const {colors} = useAppTheme();
  return <View style={[styles.infoCard, {backgroundColor: colors.surface, borderColor: colors.border}]}><View style={styles.infoHeading}><ThemedText style={typography.sectionTitle}>{title}</ThemedText>{onEdit ? <IconButton icon="edit" label={`Edit ${title}`} onPress={onEdit} /> : null}</View>{children}</View>;
}

function InfoRow({label, value}: {label: string; value: string}) { return <View style={styles.infoRow}><ThemedText tone="muted" style={typography.label}>{label}</ThemedText><ThemedText tone="secondary" style={typography.body}>{value}</ThemedText></View>; }
function Field({label, children}: React.PropsWithChildren<{label: string}>) { return <View style={styles.field}><ThemedText tone="secondary" style={typography.label}>{label}</ThemedText>{children}</View>; }

function ProgressiveSection({title, icon, children}: React.PropsWithChildren<{title: string; icon: React.ComponentProps<typeof AppIcon>['name']}>) {
  const {colors} = useAppTheme();
  const [open, setOpen] = useState(false);
  return <View style={[styles.progressive, {backgroundColor: colors.surface, borderColor: colors.border}]}><Pressable accessibilityRole="button" accessibilityState={{expanded: open}} accessibilityLabel={`${open ? 'Hide' : 'Show'} ${title}`} onPress={() => setOpen(value => !value)} style={styles.progressiveHeader}><View style={styles.progressiveTitle}><AppIcon name={icon} /><ThemedText style={typography.cardTitle}>{title}</ThemedText></View><AppIcon name={open ? 'expand-less' : 'expand-more'} /></Pressable>{open ? <View style={[styles.progressiveBody, {borderTopColor: colors.divider}]}>{children}</View> : null}</View>;
}

function SheetOption({label, selected, onPress}: {label: string; selected?: boolean; onPress: () => void}) {
  const {colors} = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{selected}} onPress={onPress} style={[styles.sheetOption, {borderBottomColor: colors.divider}]}><ThemedText style={styles.sheetOptionLabel}>{label}</ThemedText>{selected ? <AppIcon name="check" color={colors.primary} /> : null}</Pressable>;
}

const styles = StyleSheet.create({
  content: {paddingTop: spacing.xs}, missing: {flex: 1, justifyContent: 'center'}, appBar: {height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, appBarActions: {flexDirection: 'row'},
  hero: {width: '100%', height: 430, borderRadius: radii.lg, resizeMode: 'contain'}, titleRow: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs}, title: {fontSize: 25, lineHeight: 32, fontWeight: '800', flex: 1}, chips: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs},
  actionCard: {borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm}, actionCopy: {gap: spacing.xs}, actionLabel: {fontSize: 12, lineHeight: 16, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.7}, completeButton: {alignSelf: 'stretch'},
  noCollection: {minHeight: 48, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 4}, noCollectionLabel: {fontSize: 13, fontWeight: '700'}, collectionCard: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm}, collectionHeading: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, detailSuggestion: {borderRadius: radii.md, padding: spacing.sm, gap: spacing.sm}, suggestionRow: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm}, textLink: {minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start'}, textLinkLabel: {fontSize: 14, fontWeight: '800'},
  infoCard: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm}, infoHeading: {minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, infoRow: {gap: 4},
  progressive: {borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden'}, progressiveHeader: {minHeight: 58, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, progressiveTitle: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, progressiveBody: {borderTopWidth: 1, padding: spacing.md, gap: spacing.sm},
  reminderCard: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm}, reminderCopy: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, smallButton: {minHeight: 48, paddingHorizontal: spacing.sm},
  dangerZone: {borderTopWidth: 1, paddingTop: spacing.lg, gap: spacing.sm}, deleteButton: {minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs}, deleteLabel: {fontSize: 15, fontWeight: '800'},
  field: {gap: spacing.xs}, input: {minHeight: 52, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, fontSize: 16}, multiline: {minHeight: 92, textAlignVertical: 'top'}, sheetOption: {minHeight: 54, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, sheetOptionLabel: {fontSize: 15, fontWeight: '700', textTransform: 'capitalize'},
});
