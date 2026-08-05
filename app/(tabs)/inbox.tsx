import React, {useMemo, useState} from 'react';
import {Alert, FlatList, Pressable, StyleSheet, TextInput, View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {ImportButton} from '@/components/ImportButton';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  BottomActionSheet,
  CollectionChip,
  EmptyState,
  IconButton,
  InboxReviewCard,
  InlineBanner,
  PrimaryButton,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {automaticScreenshotCoordinator} from '@/services/automaticScreenshots/runtime';
import type {Collection} from '@/types';
import {isCollectionArchived, normalizeCollectionName} from '@/services/collections/collectionSimilarity';

export default function Inbox() {
  const allShots = useAppStore(state => state.screenshots);
  const allCollections = useAppStore(state => state.collections);
  const suggestions = useAppStore(state => state.suggestedCollections);
  const smartCollectionsEnabled = useAppStore(state => state.settings.smartCollectionsEnabled);
  const update = useAppStore(state => state.updateScreenshot);
  const updateMany = useAppStore(state => state.updateScreenshots);
  const assignMany = useAppStore(state => state.assignScreenshotsToCollection);
  const acceptSuggestion = useAppStore(state => state.acceptCollectionSuggestion);
  const createCollection = useAppStore(state => state.createCollection);
  const restoreCollection = useAppStore(state => state.restoreCollection);
  const shots = useMemo(() => allShots.filter(item => item.status === 'inbox'), [allShots]);
  const router = useRouter();
  const {colors} = useAppTheme();

  // Pre-compute lookup maps once — avoids O(n) searches per FlatList item
  const collectionById = useMemo(() => new Map(allCollections.map(c => [c.id, c])), [allCollections]);
  const collectionCountById = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allShots) {
      if (item.collectionId) counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
    }
    return counts;
  }, [allShots]);

  // Pre-compute pending suggestion lookup: screenshotId -> suggestion proposedName
  const pendingSuggestionByScreenshotId = useMemo(() => {
    if (!smartCollectionsEnabled) return new Map<string, string>();
    const map = new Map<string, string>();
    for (const s of suggestions) {
      if (s.status !== 'pending') continue;
      for (const id of s.screenshotIds) {
        if (!map.has(id)) map.set(id, s.proposedName);
      }
    }
    return map;
  }, [suggestions, smartCollectionsEnabled]);

  const collections = useMemo(() => allCollections.filter(item => !isCollectionArchived(item)), [allCollections]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collectionTarget, setCollectionTarget] = useState<string[]>();
  const [collectionSearch, setCollectionSearch] = useState('');
  const [createTarget, setCreateTarget] = useState<string[]>();
  const [newCollectionName, setNewCollectionName] = useState('');
  const [similarCollection, setSimilarCollection] = useState<Collection>();
  const [tagSheet, setTagSheet] = useState(false);
  const [tag, setTag] = useState('');
  const [moreTarget, setMoreTarget] = useState<string>();
  const [notice, setNotice] = useState('');


  const closeSelection = () => { setSelectionMode(false); setSelected(new Set()); };
  const toggle = (id: string) => { setSelectionMode(true); setSelected(current => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; }); };
  const selectedIds = [...selected];
  const chooseCollection = (collectionId: string) => {
    if (!collectionTarget?.length) return;
    assignMany(collectionTarget, collectionId);
    setCollectionTarget(undefined);
    setCollectionSearch('');
  };
  const openCreate = (ids: string[]) => { setCreateTarget(ids); setNewCollectionName(''); setSimilarCollection(undefined); };
  const saveCollection = (allowSimilar = false) => {
    if (!createTarget?.length) return;
    const result = createCollection(newCollectionName, {screenshotIds: createTarget, allowSimilar});
    if (result.similarCollection && !result.collection) { setSimilarCollection(result.similarCollection); return; }
    if (result.collection) { setCreateTarget(undefined); setSimilarCollection(undefined); }
  };
  const useSimilar = () => {
    if (!similarCollection || !createTarget) return;
    if (isCollectionArchived(similarCollection)) restoreCollection(similarCollection.id);
    if (!assignMany(createTarget, similarCollection.id)) {
      setNotice('That collection could not be used. Your screenshots are still in Inbox.');
      return;
    }
    setCreateTarget(undefined);
    setSimilarCollection(undefined);
  };
  const addTags = () => {
    const value = tag.trim();
    if (!value) return;
    selectedIds.forEach(id => { const item = allShots.find(shot => shot.id === id); if (item && !item.tags.includes(value)) update(id, {tags: [...item.tags, value]}); });
    setTag(''); setTagSheet(false);
  };
  const acceptItem = (id: string) => {
    const item = allShots.find(shot => shot.id === id);
    if (!item) return;
    const pending = smartCollectionsEnabled ? suggestions.find(suggestion => suggestion.status === 'pending' && suggestion.screenshotIds.includes(id)) : undefined;
    if (pending) {
      if (!acceptSuggestion(pending.id)) setNotice('That collection suggestion changed. The screenshot is still in Inbox; choose or create a collection to continue.');
      return;
    }
    if (smartCollectionsEnabled && item.suggestedCollectionId) { assignMany([id], item.suggestedCollectionId, {organize: true}); return; }
    update(id, {status: item.suggestedAction || item.reminderAt ? 'needs-action' : 'organized', isReviewed: true});
  };

  const shownCollections = collections.filter(collection => collection.name.toLocaleLowerCase().includes(collectionSearch.toLocaleLowerCase())).sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name));
  const similarIsExact = Boolean(similarCollection && normalizeCollectionName(similarCollection.name) === normalizeCollectionName(newCollectionName));
  const headerAction = selectionMode ? <IconButton icon="close" label="Exit selection mode" onPress={closeSelection} /> : shots.length ? <SecondaryButton label="Select" icon="checklist" onPress={() => setSelectionMode(true)} style={styles.selectButton} /> : undefined;

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <AppHeader title={selectionMode ? `${selected.size} selected` : 'Activity'} subtitle={selectionMode ? 'Choose an action below' : `${shots.length} unreviewed items`} action={headerAction} />
      {notice ? <InlineBanner message={notice} actionLabel="Dismiss" onAction={() => setNotice('')} /> : null}
      {selectionMode ? <View style={styles.selectionOptions}><Pressable accessibilityRole="button" onPress={() => setSelected(new Set(shots.map(item => item.id)))} style={styles.selectionLink}><ThemedText style={styles.selectionLabel}>Select all</ThemedText></Pressable><Pressable accessibilityRole="button" onPress={() => setSelected(new Set())} style={styles.selectionLink}><ThemedText style={styles.selectionLabel}>Clear</ThemedText></Pressable></View> : null}

      {shots.length ? <FlatList
        data={shots}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews
        renderItem={({item}) => {
          const assignedCollection = item.collectionId ? collectionById.get(item.collectionId) : undefined;
          const pendingSuggestionName = smartCollectionsEnabled ? pendingSuggestionByScreenshotId.get(item.id) : undefined;
          const suggestedExistingName = smartCollectionsEnabled && item.suggestedCollectionId ? collectionById.get(item.suggestedCollectionId)?.name : undefined;
          return <InboxReviewCard
            item={item}
            selectionMode={selectionMode}
            selected={selected.has(item.id)}
            assignedCollection={assignedCollection}
            pendingSuggestionName={pendingSuggestionName}
            suggestedExistingName={suggestedExistingName}
            onToggle={() => toggle(item.id)}
            onOpen={() => router.push(`/screenshot/${item.id}`)}
            onAccept={() => acceptItem(item.id)}
            onChangeCollection={() => setCollectionTarget([item.id])}
            onCreateCollection={() => openCreate([item.id])}
            onOrganizeLater={() => setNotice('Kept in Inbox for later.')}
            onFavorite={() => update(item.id, {isFavorite: !item.isFavorite})}
            onMore={() => setMoreTarget(item.id)}
          />;
        }}
      /> : <View style={styles.emptyWrap}><EmptyState icon="check-circle" title="All caught up" body="You don't have any new activity right now. When you import new screenshots, they'll appear here for review." actionLabel="Import screenshots" onAction={() => router.push('/(tabs)/add')} /></View>}

      {selectionMode ? <View style={[styles.bulkBar, {backgroundColor: colors.surfaceElevated, borderColor: colors.border}]}><BulkAction icon="collections-bookmark" label="Collection" disabled={!selected.size} onPress={() => setCollectionTarget(selectedIds)} /><BulkAction icon="create-new-folder" label="Create" disabled={!selected.size} onPress={() => openCreate(selectedIds)} /><BulkAction icon="sell" label="Add tags" disabled={!selected.size} onPress={() => setTagSheet(true)} /><BulkAction icon="check-circle-outline" label="Organize" disabled={!selected.size} onPress={() => {updateMany(selectedIds, {status: 'organized', isReviewed: true}); closeSelection();}} /><BulkAction icon="archive" label="Archive" disabled={!selected.size} onPress={() => {updateMany(selectedIds, {status: 'archived'}); closeSelection();}} /></View> : null}

      <BottomActionSheet visible={Boolean(collectionTarget)} title="Choose collection" onClose={() => setCollectionTarget(undefined)}>
        <TextInput accessibilityLabel="Search collections" value={collectionSearch} onChangeText={setCollectionSearch} placeholder="Search collections" placeholderTextColor={colors.textMuted} style={[styles.textInput, {color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface}]} />
        {shownCollections.length ? shownCollections.map(collection => <CollectionChip key={collection.id} collection={collection} count={collectionCountById.get(collection.id) ?? 0} onPress={() => chooseCollection(collection.id)} />) : <InlineBanner message="No matching collections. Create a new one instead." />}
        <SecondaryButton label="Create new collection" icon="create-new-folder" onPress={() => {const ids = collectionTarget || []; setCollectionTarget(undefined); openCreate(ids);}} />
      </BottomActionSheet>

      <BottomActionSheet visible={Boolean(createTarget)} title="Create collection" onClose={() => setCreateTarget(undefined)}>
        <TextInput accessibilityLabel="New collection name" value={newCollectionName} maxLength={60} onChangeText={value => {setNewCollectionName(value); setSimilarCollection(undefined);}} placeholder="Collection name" placeholderTextColor={colors.textMuted} style={[styles.textInput, {color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface}]} />
        {similarCollection ? <InlineBanner message={`A similar collection already exists: ${similarCollection.name}`} tone="warning" /> : null}
        {similarCollection ? <><View style={styles.similarActions}><PrimaryButton label={isCollectionArchived(similarCollection) ? 'Restore and use' : 'Use existing'} onPress={useSimilar} style={styles.halfButton} />{!similarIsExact ? <SecondaryButton label="Create anyway" onPress={() => saveCollection(true)} style={styles.halfButton} /> : null}</View><SecondaryButton label="Cancel" onPress={() => {setCreateTarget(undefined); setSimilarCollection(undefined);}} /></> : <PrimaryButton label="Save collection" disabled={!newCollectionName.trim()} onPress={() => saveCollection()} />}
      </BottomActionSheet>

      <BottomActionSheet visible={tagSheet} title="Add tag to selected" onClose={() => setTagSheet(false)}><TextInput accessibilityLabel="Tag name" value={tag} onChangeText={setTag} placeholder="Tag name" placeholderTextColor={colors.textMuted} style={[styles.textInput, {color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface}]} /><PrimaryButton label="Add tag" disabled={!tag.trim()} onPress={addTags} /></BottomActionSheet>

      <BottomActionSheet visible={Boolean(moreTarget)} title="Screenshot actions" onClose={() => setMoreTarget(undefined)}><SecondaryButton label="Open details" icon="open-in-new" onPress={() => {const id = moreTarget; setMoreTarget(undefined); if (id) router.push(`/screenshot/${id}`);}} /><SecondaryButton label="Archive" icon="archive" onPress={() => {if (moreTarget) update(moreTarget, {status: 'archived'}); setMoreTarget(undefined);}} /><SecondaryButton label="Delete screenshot" icon="delete-outline" onPress={() => {const id = moreTarget; setMoreTarget(undefined); if (id) Alert.alert('Delete screenshot?', 'This removes the screenshot and its local ReFind copy.', [{text: 'Cancel'}, {text: 'Delete', style: 'destructive', onPress: async () => {const item = allShots.find(shot => shot.id === id); if (item) await automaticScreenshotCoordinator.deleteImportedScreenshot(item);}}]);}} /></BottomActionSheet>
    </AppScreen>
  );
}

function BulkAction({icon, label, onPress, disabled}: {icon: React.ComponentProps<typeof AppIcon>['name']; label: string; onPress: () => void; disabled?: boolean}) { return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed}) => [styles.bulkAction, disabled && styles.disabled, pressed && styles.pressed]}><AppIcon name={icon} /><ThemedText style={styles.bulkLabel}>{label}</ThemedText></Pressable>; }

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0}, selectButton: {minHeight: 48, paddingHorizontal: spacing.sm}, selectionOptions: {flexDirection: 'row', justifyContent: 'flex-end'}, selectionLink: {minWidth: 72, minHeight: 48, alignItems: 'center', justifyContent: 'center'}, selectionLabel: {fontSize: 13, fontWeight: '800'}, list: {gap: spacing.sm, paddingBottom: spacing.md}, emptyWrap: {flex: 1, justifyContent: 'center', gap: spacing.sm},
  bulkBar: {marginHorizontal: -spacing.md, borderTopWidth: 1, minHeight: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around'}, bulkAction: {minWidth: 60, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 4}, bulkLabel: {...typography.label, fontSize: 9}, textInput: {minHeight: 52, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, fontSize: 16}, similarActions: {flexDirection: 'row', gap: spacing.sm}, halfButton: {flex: 1}, disabled: {opacity: 0.4}, pressed: {opacity: 0.65},
});
