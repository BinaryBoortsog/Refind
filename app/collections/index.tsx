import React, {useMemo, useState} from 'react';
import {FlatList, Pressable, StyleSheet, TextInput, View} from 'react-native';
import {MaterialIcons} from '@expo/vector-icons';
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
  SearchField,
  SecondaryButton,
  ScreenshotThumbnail,
  ThemedText,
} from '@/components/ui';
import {componentHeights, radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useAppStore} from '@/stores/useAppStore';
import {Collection, ScreenshotItem} from '@/types';
import {isCollectionArchived, normalizeCollectionName} from '@/utils/folders';

type CollectionTab = 'active' | 'archived';
type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

export default function FoldersScreen() {
  const router = useRouter();
  const {colors} = useAppTheme();
  const collections = useAppStore(state => state.collections);
  const screenshots = useAppStore(state => state.screenshots);
  const createCollection = useAppStore(state => state.createCollection);
  const findSimilarCollection = useAppStore(state => state.findSimilarCollection);
  const renameCollection = useAppStore(state => state.renameCollection);
  const pinCollection = useAppStore(state => state.pinCollection);
  const archiveCollection = useAppStore(state => state.archiveCollection);
  const restoreCollection = useAppStore(state => state.restoreCollection);
  const deleteCollection = useAppStore(state => state.deleteCollection);

  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<CollectionTab>('active');
  const [editingCollection, setEditingCollection] = useState<Collection>();
  const [managedCollection, setManagedCollection] = useState<Collection>();
  const [deleteTarget, setDeleteTarget] = useState<Collection>();
  const [editorVisible, setEditorVisible] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [similarCollection, setSimilarCollection] = useState<Collection>();
  const [notice, setNotice] = useState('');

  const counts = useMemo(() => {
    const byCollection = new Map<string, ScreenshotItem[]>();
    screenshots.forEach(item => {
      if (!item.collectionId) return;
      const current = byCollection.get(item.collectionId) ?? [];
      current.push(item);
      byCollection.set(item.collectionId, current);
    });
    return byCollection;
  }, [screenshots]);

  const activeCount = collections.filter(collection => !isCollectionArchived(collection)).length;
  const archivedCount = collections.length - activeCount;
  const similarIsExact = Boolean(similarCollection && normalizeCollectionName(similarCollection.name) === normalizeCollectionName(name));

  const visibleCollections = useMemo(() => {
    const normalizedQuery = normalizeCollectionName(query);
    return collections
      .filter(collection => isCollectionArchived(collection) === (tab === 'archived'))
      .filter(collection => !normalizedQuery || normalizeCollectionName([collection.name, collection.description].filter(Boolean).join(' ')).includes(normalizedQuery))
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name));
  }, [collections, tab, query]);

  const openCreate = () => {
    setEditingCollection(undefined);
    setName('');
    setNameError('');
    setSimilarCollection(undefined);
    setEditorVisible(true);
  };

  const openRename = (collection: Collection) => {
    setManagedCollection(undefined);
    setEditingCollection(collection);
    setName(collection.name);
    setNameError('');
    setSimilarCollection(undefined);
    setEditorVisible(true);
  };

  const closeEditor = () => {
    setEditorVisible(false);
    setEditingCollection(undefined);
    setSimilarCollection(undefined);
    setNameError('');
  };

  const openCollection = (collection: Collection) => {
    router.push({pathname: '/(tabs)', params: {collection: collection.id}});
  };

  const saveCollection = (allowSimilar = false) => {
    const clean = name.trim();
    if (!clean) { setNameError('Enter a folder name.'); return; }
    if (clean.length > 60) { setNameError('Use 60 characters or fewer.'); return; }
    const duplicate = findSimilarCollection(clean, editingCollection?.id);
    if (duplicate && (!allowSimilar || normalizeCollectionName(duplicate.name) === normalizeCollectionName(clean))) {
      setSimilarCollection(duplicate);
      return;
    }
    if (editingCollection) {
      if (!renameCollection(editingCollection.id, clean, {allowSimilar})) {
        setNameError('Enter a unique folder name.');
        return;
      }
      setNotice(`Renamed to “${clean}”.`);
      closeEditor();
      return;
    }
    const created = createCollection(clean, {allowSimilar});
    if (!created.collection) {
      if (created.similarCollection) setSimilarCollection(created.similarCollection);
      else setNameError('Enter a unique folder name.');
      return;
    }
    setNotice(`Created “${created.collection.name}”.`);
    closeEditor();
  };

  const performDelete = () => {
    if (!deleteTarget) return;
    const removedName = deleteTarget.name;
    deleteCollection(deleteTarget.id);
    setDeleteTarget(undefined);
    setNotice(`Deleted “${removedName}”. Your screenshots are still in Library.`);
  };

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <View style={styles.topRow}>
        <IconButton icon="arrow-back" label="Back" onPress={() => router.back()} />
        <View style={styles.flex}>
          <AppHeader
            title="Folders"
            subtitle={`${activeCount} active${archivedCount ? ` · ${archivedCount} archived` : ''}`}
            action={<IconButton icon="add" label="Create folder" onPress={openCreate} />}
          />
        </View>
      </View>

      {notice ? <InlineBanner message={notice} tone="success" actionLabel="Dismiss" onAction={() => setNotice('')} /> : null}

      <SearchField value={query} onChangeText={setQuery} placeholder="Search folders" />

      <View accessibilityRole="tablist" style={styles.tabs}>
        <FolderTabButton label="Active" count={activeCount} selected={tab === 'active'} onPress={() => setTab('active')} />
        <FolderTabButton label="Archived" count={archivedCount} selected={tab === 'archived'} onPress={() => setTab('archived')} />
      </View>

      <FlatList
        data={visibleCollections}
        keyExtractor={collection => collection.id}
        contentContainerStyle={[styles.list, !visibleCollections.length && styles.emptyList]}
        showsVerticalScrollIndicator={false}
        renderItem={({item}) => (
          <FolderCard
            collection={item}
            screenshots={counts.get(item.id) ?? []}
            onOpen={() => openCollection(item)}
            onManage={() => setManagedCollection(item)}
          />
        )}
        ListEmptyComponent={query ? (
          <EmptyState icon="search-off" title="No matching folders" body="Try another name." actionLabel="Clear search" onAction={() => setQuery('')} />
        ) : tab === 'archived' ? (
          <EmptyState icon="archive" title="No archived folders" body="Archived folders can be restored here later." />
        ) : (
          <EmptyState icon="create-new-folder" title="No folders yet" body="Create a folder to organize your screenshots." actionLabel="Create folder" onAction={openCreate} />
        )}
      />

      <BottomActionSheet visible={editorVisible} title={editingCollection ? 'Rename folder' : 'Create folder'} onClose={closeEditor}>
        <View style={styles.fieldBlock}>
          <ThemedText style={styles.fieldLabel}>Name</ThemedText>
          <TextInput
            autoFocus
            accessibilityLabel="Folder name"
            value={name}
            onChangeText={value => {setName(value); setNameError(''); setSimilarCollection(undefined);}}
            placeholder="For example, Work"
            placeholderTextColor={colors.textMuted}
            maxLength={61}
            returnKeyType="done"
            onSubmitEditing={() => saveCollection()}
            style={[styles.nameInput, {backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary}]}
          />
          {nameError ? <ThemedText accessibilityRole="alert" tone="danger" style={typography.supporting}>{nameError}</ThemedText> : null}
        </View>

        {similarCollection ? (
          <View accessibilityRole="alert" style={[styles.similarCard, {backgroundColor: colors.warningContainer}]}>
            <AppIcon name="content-copy" />
            <View style={styles.flex}>
              <ThemedText style={styles.similarTitle}>{similarIsExact ? 'A folder with this name already exists' : 'A similar folder already exists'}</ThemedText>
              <ThemedText tone="secondary">{similarCollection.name}</ThemedText>
            </View>
          </View>
        ) : null}

        {similarCollection ? (
          <>
            <PrimaryButton label="Use existing" icon="folder-open" onPress={() => {closeEditor(); openCollection(similarCollection);}} />
            {!similarIsExact ? <SecondaryButton label={editingCollection ? 'Rename anyway' : 'Create anyway'} onPress={() => saveCollection(true)} /> : null}
          </>
        ) : <PrimaryButton label={editingCollection ? 'Save name' : 'Create folder'} icon={editingCollection ? 'check' : 'create-new-folder'} onPress={() => saveCollection()} />}
        <SecondaryButton label="Cancel" onPress={closeEditor} />
      </BottomActionSheet>

      <BottomActionSheet visible={Boolean(managedCollection)} title={managedCollection?.name ?? 'Folder actions'} onClose={() => setManagedCollection(undefined)}>
        {managedCollection ? (
          <>
            <ActionRow icon="photo-library" label="View screenshots" onPress={() => {setManagedCollection(undefined); openCollection(managedCollection);}} />
            {!isCollectionArchived(managedCollection) ? <ActionRow icon="push-pin" label={managedCollection.isPinned ? 'Unpin folder' : 'Pin folder'} selected={managedCollection.isPinned} onPress={() => {pinCollection(managedCollection.id, !managedCollection.isPinned); setManagedCollection(undefined);}} /> : null}
            <ActionRow icon="edit" label="Rename" onPress={() => openRename(managedCollection)} />
            {isCollectionArchived(managedCollection)
              ? <ActionRow icon="unarchive" label="Restore folder" onPress={() => {restoreCollection(managedCollection.id); setManagedCollection(undefined); setNotice(`Restored “${managedCollection.name}”.`);}} />
              : <ActionRow icon="archive" label="Archive folder" onPress={() => {archiveCollection(managedCollection.id); setManagedCollection(undefined); setNotice(`Archived “${managedCollection.name}”.`);}} />}
            <ActionRow icon="delete-outline" label="Delete folder" danger onPress={() => {setDeleteTarget(managedCollection); setManagedCollection(undefined);}} />
          </>
        ) : null}
      </BottomActionSheet>

      <BottomActionSheet visible={Boolean(deleteTarget)} title={`Delete “${deleteTarget?.name ?? ''}”?`} onClose={() => setDeleteTarget(undefined)}>
        <View style={[styles.deleteExplanation, {backgroundColor: colors.surfaceMuted}]}>
          <AppIcon name="folder-open" size={28} />
          <View style={styles.flex}>
            <ThemedText style={typography.cardTitle}>Only the folder will be deleted</ThemedText>
            <ThemedText tone="secondary" style={typography.body}>Screenshots, text, reminders, and favorites will stay in ReFind.</ThemedText>
          </View>
        </View>
        <DangerButton label="Delete folder" onPress={performDelete} />
        <SecondaryButton label="Cancel" onPress={() => setDeleteTarget(undefined)} />
      </BottomActionSheet>
    </AppScreen>
  );
}

function FolderTabButton({label, count, selected, onPress}: {label: string; count: number; selected: boolean; onPress: () => void}) {
  const {colors} = useAppTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${label}, ${count}`}
      accessibilityState={{selected}}
      onPress={onPress}
      style={({pressed}) => [styles.tab, selected && {backgroundColor: colors.primaryContainer}, pressed && styles.pressed]}
    >
      <ThemedText style={[styles.tabLabel, selected && {color: colors.primary}]}>{label}</ThemedText>
      <View style={[styles.tabCount, {backgroundColor: selected ? colors.primary : colors.surfaceMuted}]}><ThemedText style={[styles.tabCountText, selected && {color: colors.textOnAccent}]}>{count}</ThemedText></View>
    </Pressable>
  );
}

function FolderCard({collection, screenshots, onOpen, onManage}: {collection: Collection; screenshots: ScreenshotItem[]; onOpen: () => void; onManage: () => void}) {
  const {colors} = useAppTheme();
  const sourceLabel = collection.isPrebuilt ? 'Prebuilt' : 'Custom';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${collection.name}, ${screenshots.length} ${screenshots.length === 1 ? 'screenshot' : 'screenshots'}`}
      onPress={onOpen}
      style={({pressed}) => [styles.collectionCard, {backgroundColor: colors.surface, borderColor: colors.border}, pressed && styles.cardPressed]}
    >
      <ThumbnailStack screenshots={screenshots} icon={(collection.icon || 'folder') as IconName} />
      <View style={styles.cardCopy}>
        <View style={styles.titleRow}>
          <ThemedText numberOfLines={2} style={[typography.cardTitle, styles.flex]}>{collection.name}</ThemedText>
          {collection.isPinned ? <AppIcon name="push-pin" size={17} color={colors.primary} /> : null}
        </View>
        <ThemedText tone="secondary" style={typography.supporting}>{screenshots.length} {screenshots.length === 1 ? 'screenshot' : 'screenshots'}</ThemedText>
        <Badge text={isCollectionArchived(collection) ? 'Archived' : sourceLabel} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Manage ${collection.name}`} onPress={event => {event.stopPropagation(); onManage();}} style={({pressed}) => [styles.manageButton, pressed && styles.pressed]}>
        <AppIcon name="more-vert" />
      </Pressable>
    </Pressable>
  );
}

function ThumbnailStack({screenshots, icon}: {screenshots: ScreenshotItem[]; icon: IconName}) {
  const {colors} = useAppTheme();
  if (!screenshots.length) {
    return <View accessibilityLabel="Empty folder" style={[styles.emptyCover, {backgroundColor: colors.primaryContainer}]}><AppIcon name={icon} size={30} color={colors.primary} /></View>;
  }
  return (
    <View accessibilityLabel={`Preview of ${screenshots.length} screenshots`} style={styles.coverStack}>
      {screenshots.slice(0, 3).map((item, index) => <ScreenshotThumbnail key={item.id} item={item} style={[styles.coverImage, {left: index * 18, zIndex: 3 - index, borderColor: colors.surface}]} />)}
      {screenshots.length > 3 ? <View style={[styles.moreCount, {backgroundColor: colors.overlay}]}><ThemedText style={styles.moreCountText}>+{screenshots.length - 3}</ThemedText></View> : null}
    </View>
  );
}

function ActionRow({icon, label, onPress, selected, danger}: {icon: IconName; label: string; onPress: () => void; selected?: boolean; danger?: boolean}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={selected == null ? undefined : {selected}} onPress={onPress} style={({pressed}) => [styles.actionRow, {borderBottomColor: colors.divider}, pressed && styles.pressed]}>
      <AppIcon name={icon} color={danger ? colors.danger : selected ? colors.primary : colors.textSecondary} />
      <ThemedText tone={danger ? 'danger' : 'primary'} style={styles.actionLabel}>{label}</ThemedText>
      <AppIcon name="chevron-right" color={danger ? colors.danger : colors.textMuted} />
    </Pressable>
  );
}

function DangerButton({label, onPress}: {label: string; onPress: () => void}) {
  const {colors} = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({pressed}) => [styles.dangerButton, {backgroundColor: colors.danger}, pressed && styles.pressed]}><AppIcon name="delete-outline" color={colors.textOnAccent} /><ThemedText style={[styles.dangerButtonLabel, {color: colors.textOnAccent}]}>{label}</ThemedText></Pressable>;
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0},
  topRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  flex: {flex: 1},
  tabs: {minHeight: 48, flexDirection: 'row', gap: spacing.xs},
  tab: {flex: 1, minHeight: 48, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs},
  tabLabel: {fontSize: 14, fontWeight: '800'},
  tabCount: {minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  tabCountText: {fontSize: 11, fontWeight: '800'},
  list: {gap: spacing.sm, paddingBottom: spacing.xl},
  emptyList: {flexGrow: 1, justifyContent: 'center'},
  collectionCard: {minHeight: 116, borderWidth: 1, borderRadius: radii.lg, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  cardCopy: {flex: 1, gap: spacing.xs},
  titleRow: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs},
  manageButton: {width: componentHeights.touchTarget, height: componentHeights.touchTarget, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center'},
  emptyCover: {width: 92, height: 96, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center'},
  coverStack: {position: 'relative', width: 92, height: 96},
  coverImage: {position: 'absolute', top: 0, width: 56, height: 92, borderRadius: radii.sm, borderWidth: 2},
  moreCount: {position: 'absolute', right: 0, bottom: 4, minWidth: 30, height: 24, paddingHorizontal: 5, borderRadius: 12, zIndex: 6, alignItems: 'center', justifyContent: 'center'},
  moreCountText: {color: '#FFFFFF', fontSize: 10, fontWeight: '800'},
  fieldBlock: {gap: spacing.xs},
  fieldLabel: {...typography.label, textTransform: 'uppercase', letterSpacing: 0.7},
  nameInput: {minHeight: componentHeights.input, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, fontSize: 16},
  similarCard: {borderRadius: radii.md, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  similarTitle: {fontSize: 13, lineHeight: 18, fontWeight: '800'},
  actionRow: {minHeight: 58, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  actionLabel: {flex: 1, fontSize: 15, fontWeight: '700'},
  deleteExplanation: {borderRadius: radii.md, padding: spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm},
  dangerButton: {minHeight: componentHeights.button, borderRadius: radii.md, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs},
  dangerButtonLabel: {fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.68},
  cardPressed: {opacity: 0.82, transform: [{scale: 0.995}]},
});
