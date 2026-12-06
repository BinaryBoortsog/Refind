import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Alert, FlatList, Linking, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppIcon,
  AppScreen,
  BottomActionSheet,
  CollectionChip,
  EmptyState,
  InboxReviewCard,
  InlineBanner,
  PrimaryButton,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useScreenshotImporter} from '@/hooks/useScreenshotImporter';
import {automaticScreenshotCoordinator} from '@/services/automaticScreenshots/runtime';
import type {Collection, ScreenshotItem} from '@/types';
import {copyToClipboard} from '@/utils/clipboard';
import {isCollectionArchived, normalizeCollectionName} from '@/utils/folders';
import {extractCodesFromScreenshot, extractLinksFromScreenshot} from '@/utils/links';

const InboxRow = memo(function InboxRow({
  item,
  selectionMode,
  selected,
  assignedCollection,
  firstLink,
  firstCode,
  onToggleId,
  onOpenId,
  onSaveId,
  onIgnoreId,
  onChooseFolderId,
  onFavoriteId,
  onCopyTextId,
  onCopyLinkUrl,
  onOpenLinkUrl,
  onCopyCodeValue,
}: {
  item: ScreenshotItem;
  selectionMode: boolean;
  selected: boolean;
  assignedCollection?: Collection;
  firstLink?: string;
  firstCode?: string;
  onToggleId: (id: string) => void;
  onOpenId: (id: string) => void;
  onSaveId: (id: string) => void;
  onIgnoreId: (id: string) => void;
  onChooseFolderId: (id: string) => void;
  onFavoriteId: (id: string) => void;
  onCopyTextId: (id: string) => void;
  onCopyLinkUrl: (url: string) => void;
  onOpenLinkUrl: (url: string) => void;
  onCopyCodeValue: (code: string) => void;
}) {
  const onToggle = useCallback(() => onToggleId(item.id), [onToggleId, item.id]);
  const onOpen = useCallback(() => onOpenId(item.id), [onOpenId, item.id]);
  const onSave = useCallback(() => onSaveId(item.id), [onSaveId, item.id]);
  const onIgnore = useCallback(() => onIgnoreId(item.id), [onIgnoreId, item.id]);
  const onChooseFolder = useCallback(() => onChooseFolderId(item.id), [onChooseFolderId, item.id]);
  const onFavorite = useCallback(() => onFavoriteId(item.id), [onFavoriteId, item.id]);
  const onCopyText = useCallback(() => onCopyTextId(item.id), [onCopyTextId, item.id]);
  const onCopyLink = useCallback(() => { if (firstLink) onCopyLinkUrl(firstLink); }, [onCopyLinkUrl, firstLink]);
  const onOpenLink = useCallback(() => { if (firstLink) onOpenLinkUrl(firstLink); }, [onOpenLinkUrl, firstLink]);
  const onCopyCode = useCallback(() => { if (firstCode) onCopyCodeValue(firstCode); }, [onCopyCodeValue, firstCode]);

  return (
    <InboxReviewCard
      item={item}
      selectionMode={selectionMode}
      selected={selected}
      assignedCollection={assignedCollection}
      firstLink={firstLink}
      firstCode={firstCode}
      onToggle={onToggle}
      onOpen={onOpen}
      onSave={onSave}
      onIgnore={onIgnore}
      onChooseFolder={onChooseFolder}
      onFavorite={onFavorite}
      onCopyText={onCopyText}
      onCopyLink={firstLink ? onCopyLink : undefined}
      onOpenLink={firstLink ? onOpenLink : undefined}
      onCopyCode={firstCode ? onCopyCode : undefined}
    />
  );
});

export default function Inbox() {
  const allShots = useAppStore(state => state.screenshots);
  const allCollections = useAppStore(state => state.collections);
  const update = useAppStore(state => state.updateScreenshot);
  const updateMany = useAppStore(state => state.updateScreenshots);
  const assignMany = useAppStore(state => state.assignScreenshotsToCollection);
  const createCollection = useAppStore(state => state.createCollection);
  const restoreCollection = useAppStore(state => state.restoreCollection);
  const shots = useMemo(() => allShots.filter(item => item.status === 'inbox'), [allShots]);
  const router = useRouter();
  const {colors} = useAppTheme();

  const collectionById = useMemo(() => new Map(allCollections.map(c => [c.id, c])), [allCollections]);
  const collectionCountById = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allShots) {
      if (item.collectionId) counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
    }
    return counts;
  }, [allShots]);

  const collections = useMemo(() => allCollections.filter(item => !isCollectionArchived(item)), [allCollections]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [folderTarget, setFolderTarget] = useState<string[]>();
  const [folderSearch, setFolderSearch] = useState('');
  const [createTarget, setCreateTarget] = useState<string[]>();
  const [newFolderName, setNewFolderName] = useState('');
  const [similarFolder, setSimilarFolder] = useState<Collection>();
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  const shotById = useMemo(() => new Map(allShots.map(shot => [shot.id, shot])), [allShots]);
  const shotByIdRef = useRef(shotById);
  useEffect(() => {
    shotByIdRef.current = shotById;
  });

  const closeSelection = useCallback(() => { setSelectionMode(false); setSelected(new Set()); }, []);
  const toggle = useCallback((id: string) => {
    setSelectionMode(true);
    setSelected(current => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);
  const selectedIds = [...selected];

  const chooseFolder = (folderId: string) => {
    if (!folderTarget?.length) return;
    assignMany(folderTarget, folderId, {organize: true});
    setFolderTarget(undefined);
    setFolderSearch('');
    setNotice('Saved to folder.');
  };

  const openCreate = useCallback((ids: string[]) => {
    setCreateTarget(ids);
    setNewFolderName('');
    setSimilarFolder(undefined);
  }, []);

  const saveFolder = (allowSimilar = false) => {
    if (!createTarget?.length) return;
    const result = createCollection(newFolderName, {screenshotIds: createTarget, allowSimilar});
    if (result.similarCollection && !result.collection) { setSimilarFolder(result.similarCollection); return; }
    if (result.collection) { setCreateTarget(undefined); setSimilarFolder(undefined); setNotice(`Saved to “${result.collection.name}”.`); }
  };

  const useSimilar = () => {
    if (!similarFolder || !createTarget) return;
    if (isCollectionArchived(similarFolder)) restoreCollection(similarFolder.id);
    if (!assignMany(createTarget, similarFolder.id, {organize: true})) {
      setNotice('That folder could not be used.');
      return;
    }
    setCreateTarget(undefined);
    setSimilarFolder(undefined);
  };

  const handleSave = useCallback((id: string) => {
    const item = shotByIdRef.current.get(id);
    if (!item) return;
    update(id, {status: item.reminderAt ? 'needs-action' : 'organized', isReviewed: true});
    setNotice('Saved to Library.');
  }, [update]);

  const handleIgnore = useCallback((id: string) => {
    const item = shotByIdRef.current.get(id);
    if (!item) return;
    Alert.alert('Ignore screenshot?', 'Removes this screenshot from ReFind. Your phone Gallery copy stays untouched.', [
      {text: 'Cancel'},
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await automaticScreenshotCoordinator.deleteImportedScreenshot(item);
          setNotice('Removed from ReFind.');
        },
      },
    ]);
  }, []);

  const handleOpen = useCallback((id: string) => router.push(`/screenshot/${id}`), [router]);
  const handleChooseFolder = useCallback((id: string) => setFolderTarget([id]), []);
  const handleFavorite = useCallback((id: string) => {
    const item = shotByIdRef.current.get(id);
    if (item) update(id, {isFavorite: !item.isFavorite});
  }, [update]);

  const handleCopyText = useCallback(async (id: string) => {
    const item = shotByIdRef.current.get(id);
    if (!item?.extractedText) return;
    const ok = await copyToClipboard(item.extractedText);
    setNotice(ok ? 'Text copied.' : 'Could not copy text.');
  }, []);

  const handleCopyLink = useCallback(async (url: string) => {
    const ok = await copyToClipboard(url);
    setNotice(ok ? 'Link copied.' : 'Could not copy link.');
  }, []);

  const handleOpenLink = useCallback(async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      setNotice('Could not open link.');
    }
  }, []);

  const handleCopyCode = useCallback(async (code: string) => {
    const ok = await copyToClipboard(code);
    setNotice(ok ? `Copied ${code}` : 'Could not copy code.');
  }, []);

  const renderInboxItem = useCallback(({item}: {item: ScreenshotItem}) => {
    const assignedCollection = item.collectionId ? collectionById.get(item.collectionId) : undefined;
    const firstLink = extractLinksFromScreenshot(item)[0];
    const firstCode = extractCodesFromScreenshot(item)[0];
    return (
      <InboxRow
        item={item}
        selectionMode={selectionMode}
        selected={selected.has(item.id)}
        assignedCollection={assignedCollection}
        firstLink={firstLink}
        firstCode={firstCode}
        onToggleId={toggle}
        onOpenId={handleOpen}
        onSaveId={handleSave}
        onIgnoreId={handleIgnore}
        onChooseFolderId={handleChooseFolder}
        onFavoriteId={handleFavorite}
        onCopyTextId={handleCopyText}
        onCopyLinkUrl={handleCopyLink}
        onOpenLinkUrl={handleOpenLink}
        onCopyCodeValue={handleCopyCode}
      />
    );
  }, [collectionById, selectionMode, selected, toggle, handleOpen, handleSave, handleIgnore, handleChooseFolder, handleFavorite, handleCopyText, handleCopyLink, handleOpenLink, handleCopyCode]);

  const shownFolders = useMemo(
    () => collections
      .filter(c => c.name.toLocaleLowerCase().includes(folderSearch.toLocaleLowerCase()))
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name)),
    [collections, folderSearch],
  );
  const similarIsExact = Boolean(similarFolder && normalizeCollectionName(similarFolder.name) === normalizeCollectionName(newFolderName));
  const {busy: importing, feedback: importFeedback, clearFeedback: clearImportFeedback, importFromLibrary} = useScreenshotImporter();

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <View style={styles.topBar}>
        <View style={styles.titleRow}>
          <ThemedText accessibilityRole="header" style={typography.screenTitle}>
            {selectionMode ? `${selected.size} selected` : 'Inbox'}
          </ThemedText>
          {!selectionMode && shots.length > 0 ? (
            <View style={[styles.countBadge, {backgroundColor: colors.primaryContainer}]}>
              <Text style={[styles.countBadgeText, {color: colors.onPrimaryContainer}]}>
                {shots.length}
              </Text>
            </View>
          ) : null}
        </View>

        {selectionMode ? (
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setSelected(selected.size === shots.length ? new Set() : new Set(shots.map(item => item.id)))}
              style={({pressed}) => [styles.headerPill, {backgroundColor: colors.surfaceMuted, borderColor: colors.border}, pressed && styles.pressed]}>
              <ThemedText style={styles.headerPillLabel}>
                {selected.size === shots.length ? 'Clear' : 'All'}
              </ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Exit selection mode"
              onPress={closeSelection}
              style={({pressed}) => [styles.headerIconPill, {backgroundColor: colors.surfaceMuted, borderColor: colors.border}, pressed && styles.pressed]}>
              <AppIcon name="close" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Import screenshots"
              onPress={importFromLibrary}
              style={({pressed}) => [styles.headerPill, {backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer}, pressed && styles.pressed]}>
              <AppIcon name="add-photo-alternate" size={17} color={colors.primary} />
              <Text style={[styles.headerPillLabel, {color: colors.onPrimaryContainer}]}>Import</Text>
            </Pressable>
            {shots.length ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Select screenshots"
                onPress={() => setSelectionMode(true)}
                style={({pressed}) => [styles.headerPill, {backgroundColor: colors.surfaceMuted, borderColor: colors.border}, pressed && styles.pressed]}>
                <AppIcon name="checklist" size={17} color={colors.textSecondary} />
                <ThemedText style={styles.headerPillLabel}>Select</ThemedText>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>

      {importing ? <InlineBanner message="Reading text and importing screenshots…" /> : null}
      {importFeedback ? <InlineBanner message={importFeedback.message} tone={importFeedback.tone} actionLabel="Dismiss" onAction={clearImportFeedback} /> : null}
      {notice ? (
        <View style={[styles.toastBanner, {backgroundColor: colors.primaryContainer}]}>
          <AppIcon name="check-circle" size={16} color={colors.primary} />
          <Text numberOfLines={1} style={[styles.toastBannerText, {color: colors.onPrimaryContainer}]}>{notice}</Text>
        </View>
      ) : null}

      {shots.length ? (
        <FlatList
          data={shots}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          initialNumToRender={5}
          maxToRenderPerBatch={4}
          windowSize={3}
          removeClippedSubviews
          renderItem={renderInboxItem}
        />
      ) : (
        <View style={styles.emptyWrap}>
          <EmptyState icon="check-circle" title="Inbox is clear" body="New or shared screenshots appear here so you can save, move to a folder, copy text/links, or ignore." actionLabel="Import screenshots" onAction={importFromLibrary} />
        </View>
      )}

      {selectionMode ? (
        <View style={[styles.bulkBar, {backgroundColor: colors.surfaceElevated, borderColor: colors.border}]}>
          <BulkAction icon="folder-open" label="Folder" disabled={!selected.size} onPress={() => setFolderTarget(selectedIds)} />
          <BulkAction icon="create-new-folder" label="New folder" disabled={!selected.size} onPress={() => openCreate(selectedIds)} />
          <BulkAction icon="check-circle-outline" label="Save" disabled={!selected.size} onPress={() => {updateMany(selectedIds, {status: 'organized', isReviewed: true}); closeSelection();}} />
          <BulkAction icon="archive" label="Archive" disabled={!selected.size} onPress={() => {updateMany(selectedIds, {status: 'archived'}); closeSelection();}} />
        </View>
      ) : null}

      <BottomActionSheet visible={Boolean(folderTarget)} title="Choose folder" onClose={() => setFolderTarget(undefined)}>
        <TextInput accessibilityLabel="Search folders" value={folderSearch} onChangeText={setFolderSearch} placeholder="Search folders" placeholderTextColor={colors.textMuted} style={[styles.textInput, {color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface}]} />
        {shownFolders.length ? (
          <View style={styles.folderGrid}>
            {shownFolders.map(folder => (
              <CollectionChip key={folder.id} collection={folder} count={collectionCountById.get(folder.id) ?? 0} onPress={() => chooseFolder(folder.id)} />
            ))}
          </View>
        ) : <InlineBanner message="No matching folders." />}
        <SecondaryButton label="Create new folder" icon="create-new-folder" onPress={() => {const ids = folderTarget || []; setFolderTarget(undefined); openCreate(ids);}} />
      </BottomActionSheet>

      <BottomActionSheet visible={Boolean(createTarget)} title="Create folder" onClose={() => setCreateTarget(undefined)}>
        <TextInput accessibilityLabel="New folder name" value={newFolderName} maxLength={60} onChangeText={value => {setNewFolderName(value); setSimilarFolder(undefined);}} placeholder="Folder name" placeholderTextColor={colors.textMuted} style={[styles.textInput, {color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface}]} />
        {similarFolder ? <InlineBanner message={`A similar folder already exists: ${similarFolder.name}`} tone="warning" /> : null}
        {similarFolder ? (
          <>
            <View style={styles.similarActions}>
              <PrimaryButton label={isCollectionArchived(similarFolder) ? 'Restore and use' : 'Use existing'} onPress={useSimilar} style={styles.halfButton} />
              {!similarIsExact ? <SecondaryButton label="Create anyway" onPress={() => saveFolder(true)} style={styles.halfButton} /> : null}
            </View>
            <SecondaryButton label="Cancel" onPress={() => {setCreateTarget(undefined); setSimilarFolder(undefined);}} />
          </>
        ) : <PrimaryButton label="Save folder" disabled={!newFolderName.trim()} onPress={() => saveFolder()} />}
      </BottomActionSheet>
    </AppScreen>
  );
}

function BulkAction({icon, label, onPress, disabled}: {icon: React.ComponentProps<typeof AppIcon>['name']; label: string; onPress: () => void; disabled?: boolean}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed}) => [styles.bulkAction, disabled && styles.disabled, pressed && styles.pressed]}>
      <AppIcon name={icon} />
      <ThemedText style={styles.bulkLabel}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0, gap: spacing.xs},
  topBar: {minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs},
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  countBadge: {minWidth: 24, height: 24, paddingHorizontal: 8, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center'},
  countBadgeText: {fontSize: 12, fontWeight: '800'},
  headerActions: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  headerPill: {height: 36, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: spacing.sm + 2, flexDirection: 'row', alignItems: 'center', gap: 5},
  headerIconPill: {width: 36, height: 36, borderWidth: 1, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center'},
  headerPillLabel: {fontSize: 13, fontWeight: '700'},
  toastBanner: {borderRadius: radii.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start'},
  toastBannerText: {fontSize: 13, fontWeight: '700'},
  list: {gap: spacing.xs + 2, paddingBottom: spacing.lg},
  emptyWrap: {flex: 1, justifyContent: 'center', gap: spacing.sm},
  bulkBar: {marginHorizontal: -spacing.md, borderTopWidth: 1, minHeight: 74, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around'},
  bulkAction: {minWidth: 60, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4},
  bulkLabel: {...typography.label, fontSize: 10},
  folderGrid: {flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.xs},
  textInput: {minHeight: 48, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, fontSize: 15},
  similarActions: {flexDirection: 'row', gap: spacing.sm},
  halfButton: {flex: 1},
  disabled: {opacity: 0.4},
  pressed: {opacity: 0.72},
});
