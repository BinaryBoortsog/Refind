import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FlatList, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions} from 'react-native';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppIcon,
  AppScreen,
  BottomActionSheet,
  CollectionChip,
  EmptyState,
  IconButton,
  ScreenshotThumbnail,
  SearchField,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useScreenshotImporter} from '@/hooks/useScreenshotImporter';
import {isCollectionArchived} from '@/utils/folders';
import {searchScreenshots} from '@/utils/search';
import {ScreenshotItem, ScreenshotStatus} from '@/types';

type Sort = 'newest' | 'oldest' | 'title';
type Filters = {collectionId?: string; noCollection?: boolean; status?: ScreenshotStatus; favorite?: boolean};

const GRID_COLUMNS = 3;
const GRID_GAP = 3;

const LibraryGridItem = memo(function LibraryGridItem({item, size, onOpen}: {item: ScreenshotItem; size: number; onOpen: (id: string) => void}) {
  const handlePress = useCallback(() => onOpen(item.id), [onOpen, item.id]);
  return (
    <Pressable style={[styles.gridCell, {width: size, height: size}]} onPress={handlePress}>
      <ScreenshotThumbnail item={item} style={styles.gridThumb} />
    </Pressable>
  );
});

export default function Library() {
  const shots = useAppStore(state => state.screenshots);
  const collections = useAppStore(state => state.collections);
  const router = useRouter();
  const params = useLocalSearchParams<{collection?: string; status?: ScreenshotStatus}>();
  const {colors} = useAppTheme();
  const {importFromLibrary} = useScreenshotImporter(() => router.push('/(tabs)/inbox'));

  const [filters, setFilters] = useState<Filters>({collectionId: params.collection, status: params.status});
  const [sort, setSort] = useState<Sort>('newest');
  const [filterSheet, setFilterSheet] = useState(false);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => setDebouncedQuery(value), 200);
  }, []);
  useEffect(() => () => { if (debounceTimer.current) clearTimeout(debounceTimer.current); }, []);

  useEffect(() => {
    setFilters(current => ({...current, collectionId: params.collection, status: params.status}));
  }, [params.collection, params.status]);

  const activeFolders = useMemo(
    () => collections.filter(c => !isCollectionArchived(c)).sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name)),
    [collections],
  );

  const collectionCountById = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of shots) {
      if (item.collectionId) counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
    }
    return counts;
  }, [shots]);

  const result = useMemo(() => {
    const items = searchScreenshots(shots, collections, debouncedQuery, {
      collectionId: filters.collectionId,
      noCollection: filters.noCollection,
      status: filters.status,
      favorite: filters.favorite,
    });
    return items.slice().sort((a, b) =>
      sort === 'oldest' ? a.createdAt.localeCompare(b.createdAt)
        : sort === 'title' ? a.title.localeCompare(b.title)
          : b.createdAt.localeCompare(a.createdAt));
  }, [shots, collections, debouncedQuery, filters, sort]);

  const activeCount = Object.values(filters).filter(Boolean).length;
  const clearFilters = useCallback(() => setFilters({}), []);
  const toggleFilter = useCallback(<K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters(current => ({
      ...current,
      [key]: current[key] === value ? undefined : value,
      ...(key === 'collectionId' ? {noCollection: undefined} : {}),
      ...(key === 'noCollection' ? {collectionId: undefined} : {}),
    }));
  }, []);

  const {width: windowWidth} = useWindowDimensions();
  const gridCellSize = Math.max(80, Math.floor((windowWidth - spacing.md * 2 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS));
  const handleOpenScreenshot = useCallback((id: string) => router.push(`/screenshot/${id}`), [router]);
  const renderGridItem = useCallback(({item}: {item: ScreenshotItem}) => (
    <LibraryGridItem item={item} size={gridCellSize} onOpen={handleOpenScreenshot} />
  ), [gridCellSize, handleOpenScreenshot]);
  const getGridItemLayout = useCallback((_: ArrayLike<ScreenshotItem> | null | undefined, index: number) => ({
    length: gridCellSize + GRID_GAP,
    offset: (gridCellSize + GRID_GAP) * index,
    index,
  }), [gridCellSize]);

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <View style={styles.logoFrame}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} resizeMode="contain" />
          </View>
          <ThemedText accessibilityRole="header" style={typography.screenTitle}>ReFind</ThemedText>
        </View>
        <View style={styles.headerActions}>
          <IconButton icon="tune" label="Filter and sort" selected={activeCount > 0 || sort !== 'newest'} badge={activeCount || undefined} onPress={() => setFilterSheet(true)} />
          <IconButton icon="folder-open" label="Manage folders" onPress={() => router.push('/collections')} />
        </View>
      </View>

      <SearchField value={query} onChangeText={handleQueryChange} placeholder="Search text, links, or folders" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderScroll} contentContainerStyle={styles.folderBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setFilters(current => ({...current, collectionId: undefined, noCollection: undefined}))}
          style={[
            styles.allPill,
            {
              borderColor: !filters.collectionId && !filters.noCollection ? colors.primary : colors.border,
              backgroundColor: !filters.collectionId && !filters.noCollection ? colors.primaryContainer : colors.surface,
            },
          ]}
        >
          <ThemedText style={[styles.allLabel, !filters.collectionId && !filters.noCollection && {color: colors.onPrimaryContainer}]}>All</ThemedText>
        </Pressable>
        {activeFolders.map(folder => (
          <CollectionChip
            key={folder.id}
            collection={folder}
            count={collectionCountById.get(folder.id) ?? 0}
            selected={filters.collectionId === folder.id}
            onPress={() => toggleFilter('collectionId', folder.id)}
          />
        ))}
      </ScrollView>

      <FlatList
        key="grid-3"
        data={result}
        keyExtractor={item => item.id}
        numColumns={GRID_COLUMNS}
        style={styles.gridList}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={[styles.list, !result.length && styles.emptyList]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={9}
        maxToRenderPerBatch={6}
        windowSize={3}
        removeClippedSubviews
        getItemLayout={getGridItemLayout}
        renderItem={renderGridItem}
        ListEmptyComponent={
          <EmptyState
            icon={query ? 'search-off' : 'photo-library'}
            title={query ? 'No matching screenshots' : 'No screenshots yet'}
            body={query ? 'Try another word or clear filters.' : 'Import screenshots or turn on auto-detection in Settings.'}
            actionLabel={activeCount ? 'Clear filters' : 'Import screenshots'}
            onAction={activeCount ? clearFilters : importFromLibrary}
          />
        }
      />

      <BottomActionSheet visible={filterSheet} title="Filter & Sort" onClose={() => setFilterSheet(false)}>
        <FilterOption label="Important / Starred" selected={Boolean(filters.favorite)} onPress={() => toggleFilter('favorite', true)} />
        <FilterOption label="No folder" selected={Boolean(filters.noCollection)} onPress={() => toggleFilter('noCollection', true)} />
        <ThemedText style={styles.sheetLabel}>STATUS</ThemedText>
        {(['inbox', 'needs-action', 'organized', 'archived'] as ScreenshotStatus[]).map(status => (
          <FilterOption key={status} label={status} selected={filters.status === status} onPress={() => toggleFilter('status', status)} />
        ))}
        <ThemedText style={styles.sheetLabel}>SORT</ThemedText>
        {([['newest', 'Newest first'], ['oldest', 'Oldest first'], ['title', 'Title (A–Z)']] as [Sort, string][]).map(([value, label]) => (
          <FilterOption key={value} label={label} selected={sort === value} onPress={() => setSort(value)} />
        ))}
        <View style={styles.sheetActions}>
          <SecondaryButton label="Reset" onPress={() => {clearFilters(); setSort('newest');}} style={styles.halfButton} />
          <SecondaryButton label="Done" onPress={() => setFilterSheet(false)} style={styles.halfButton} />
        </View>
      </BottomActionSheet>
    </AppScreen>
  );
}

function FilterOption({label, selected, onPress}: {label: string; selected: boolean; onPress: () => void}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{checked: selected}} onPress={onPress} style={({pressed}) => [styles.option, {borderBottomColor: colors.divider}, pressed && styles.pressed]}>
      <ThemedText style={styles.optionLabel}>{label}</ThemedText>
      <AppIcon name={selected ? 'check-circle' : 'radio-button-unchecked'} color={selected ? colors.primary : colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0, gap: spacing.xs},
  topBar: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  brandRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  logoFrame: {width: 52, height: 38, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF'},
  logo: {width: 72, height: 48},
  headerActions: {flexDirection: 'row', alignItems: 'center'},
  folderScroll: {flexGrow: 0, flexShrink: 0},
  folderBar: {gap: 2, paddingRight: spacing.md, alignItems: 'center'},
  allPill: {height: 36, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: spacing.md, justifyContent: 'center', marginRight: spacing.xs},
  allLabel: {fontSize: 13, fontWeight: '700'},
  gridList: {flex: 1},
  list: {gap: GRID_GAP, paddingBottom: spacing.md},
  emptyList: {flexGrow: 1, justifyContent: 'center'},
  columns: {justifyContent: 'flex-start', gap: GRID_GAP},
  gridCell: {borderRadius: 8, overflow: 'hidden'},
  gridThumb: {width: '100%', height: '100%'},
  sheetLabel: {...typography.label, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: spacing.xs},
  option: {minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  optionLabel: {fontSize: 15, fontWeight: '600', textTransform: 'capitalize'},
  sheetActions: {flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.sm},
  halfButton: {flex: 1},
  pressed: {opacity: 0.65},
});
