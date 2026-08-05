import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FlatList, Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  Badge,
  BottomActionSheet,
  CollectionChip,
  CompactScreenshotCard,
  EmptyState,
  IconButton,
  ScreenshotListItem,
  ScreenshotThumbnail,
  SearchField,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {searchCollections, searchScreenshots} from '@/utils/search';
import {isCollectionArchived} from '@/services/collections/collectionSimilarity';
import {ScreenshotSource, ScreenshotStatus} from '@/types';

type Sort = 'newest' | 'oldest' | 'updated' | 'title';
type DateRange = '7d' | '30d';
type Filters = {collectionId?: string; noCollection?: boolean; source?: ScreenshotSource; status?: ScreenshotStatus; favorite?: boolean; tag?: string; dateRange?: DateRange; primaryCategory?: string};

export default function Library() {
  const shots = useAppStore(state => state.screenshots);
  const collections = useAppStore(state => state.collections);
  const settings = useAppStore(state => state.settings);
  const setSettings = useAppStore(state => state.setSettings);
  const router = useRouter();
  const params = useLocalSearchParams<{collection?: string; category?: string; status?: ScreenshotStatus; needsAction?: string}>();
  const {colors} = useAppTheme();
  const initialCollection = params.collection || params.category;

  const [filters, setFilters] = useState<Filters>({collectionId: initialCollection, status: params.needsAction === 'true' ? 'needs-action' : params.status});
  const [sort, setSort] = useState<Sort>('newest');
  const [filterSheet, setFilterSheet] = useState(false);
  const [collectionSheet, setCollectionSheet] = useState(false);
  const [sortSheet, setSortSheet] = useState(false);
  const [collectionQuery, setCollectionQuery] = useState('');
  const [showArchivedCollections, setShowArchivedCollections] = useState(false);

  // Debounce search so keystrokes don't run O(n×fields) search synchronously
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => setDebouncedQuery(value), 200);
  }, []);
  useEffect(() => () => { if (debounceTimer.current) clearTimeout(debounceTimer.current); }, []);

  // Pre-compute maps once — avoids O(n) per-item searches inside renderItem
  const collectionById = useMemo(() => new Map(collections.map(c => [c.id, c])), [collections]);
  const collectionCountById = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of shots) {
      if (item.collectionId) counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
    }
    return counts;
  }, [shots]);

  useEffect(() => { setFilters(current => ({...current, collectionId: initialCollection, status: params.needsAction === 'true' ? 'needs-action' : params.status})); }, [initialCollection, params.status, params.needsAction]);

  const result = useMemo(() => {
    const dateFrom = filters.dateRange ? new Date(Date.now() - (filters.dateRange === '7d' ? 7 : 30) * 864e5).toISOString() : undefined;
    let items = searchScreenshots(shots, collections, debouncedQuery, {
      collectionId: filters.collectionId,
      noCollection: filters.noCollection,
      source: filters.source,
      status: filters.status,
      favorite: filters.favorite,
      tag: filters.tag,
      primaryCategory: filters.primaryCategory,
      dateFrom,
    });
    return items.slice().sort((a, b) => sort === 'oldest' ? a.createdAt.localeCompare(b.createdAt) : sort === 'updated' ? b.updatedAt.localeCompare(a.updatedAt) : sort === 'title' ? a.title.localeCompare(b.title) : b.createdAt.localeCompare(a.createdAt));
  }, [shots, collections, debouncedQuery, filters, sort]);

  const matchingCollections = useMemo(() => searchCollections(collections.filter(item => !isCollectionArchived(item)), debouncedQuery), [collections, debouncedQuery]);
  const tags = useMemo(() => Array.from(new Set(shots.flatMap(item => item.tags))).sort(), [shots]);
  const activeCount = Object.values(filters).filter(Boolean).length;
  const clearFilters = () => setFilters({});
  const toggleFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters(current => ({...current, [key]: current[key] === value ? undefined : value, ...(key === 'collectionId' ? {noCollection: undefined} : {}), ...(key === 'noCollection' ? {collectionId: undefined} : {})}));
  const filteredCollections = collections.filter(collection => (showArchivedCollections || !isCollectionArchived(collection)) && collection.name.toLocaleLowerCase().includes(collectionQuery.toLocaleLowerCase())).sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name));

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <AppHeader title="Library" subtitle={`${result.length} of ${shots.length} screenshots`} />
      <SearchField value={query} onChangeText={handleQueryChange} placeholder="Search screenshots and collections" />
      {matchingCollections.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.collectionMatches}>{matchingCollections.map(collection => <CollectionChip key={collection.id} collection={collection} count={collectionCountById.get(collection.id) ?? 0} onPress={() => setFilters(current => ({...current, collectionId: collection.id, noCollection: undefined}))} />)}</ScrollView> : null}
      <View style={styles.toolbar}><SecondaryButton label={activeCount ? `Filters · ${activeCount}` : 'Filters'} icon="tune" onPress={() => setFilterSheet(true)} style={styles.toolButton} /><SecondaryButton label="Sort" icon="sort" onPress={() => setSortSheet(true)} style={styles.toolButton} /></View>

      {activeCount ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activeFilters}>
        {filters.status ? <ActiveFilter label={filters.status} onRemove={() => toggleFilter('status', filters.status)} /> : null}
        {filters.collectionId ? <ActiveFilter label={collections.find(collection => collection.id === filters.collectionId)?.name ?? 'Collection'} onRemove={() => toggleFilter('collectionId', filters.collectionId)} /> : null}
        {filters.noCollection ? <ActiveFilter label="No collection" onRemove={() => toggleFilter('noCollection', true)} /> : null}
        {filters.source ? <ActiveFilter label={filters.source} onRemove={() => toggleFilter('source', filters.source)} /> : null}
        {filters.tag ? <ActiveFilter label={`#${filters.tag}`} onRemove={() => toggleFilter('tag', filters.tag)} /> : null}
        {filters.primaryCategory ? <ActiveFilter label={filters.primaryCategory} onRemove={() => toggleFilter('primaryCategory', filters.primaryCategory)} /> : null}
        {filters.favorite ? <ActiveFilter label="Favorites" onRemove={() => toggleFilter('favorite', true)} /> : null}
        {filters.dateRange ? <ActiveFilter label={filters.dateRange === '7d' ? 'Last 7 days' : 'Last 30 days'} onRemove={() => toggleFilter('dateRange', filters.dateRange)} /> : null}
        <Pressable accessibilityRole="button" onPress={clearFilters} style={styles.clearButton}><ThemedText style={styles.clearLabel}>Clear all</ThemedText></Pressable>
      </ScrollView> : null}

      <FlatList
        key="grid-3"
        data={result}
        keyExtractor={item => item.id}
        numColumns={3}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={[styles.list, !result.length && styles.emptyList]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={18}
        maxToRenderPerBatch={12}
        windowSize={5}
        removeClippedSubviews
        renderItem={({item}) => {
          return (
            <Pressable style={styles.gridCard} onPress={() => router.push(`/screenshot/${item.id}`)}>
              <ScreenshotThumbnail item={item} style={{width: '100%', height: '100%'}} />
            </Pressable>
          );
        }}
        ListEmptyComponent={<EmptyState icon={query ? 'search-off' : filters.status === 'archived' ? 'archive' : 'photo-library'} title={query ? 'No matching screenshots' : filters.status === 'archived' ? 'No archived items' : 'Nothing here yet'} body={query ? 'Try another word or clear a filter.' : 'Change your filters or import screenshots from Home.'} actionLabel={activeCount ? 'Clear filters' : undefined} onAction={activeCount ? clearFilters : undefined} />}
      />

      <BottomActionSheet visible={filterSheet} title="Filter screenshots" onClose={() => setFilterSheet(false)}>
        <SheetLabel>Collection</SheetLabel><Pressable accessibilityRole="button" onPress={() => setCollectionSheet(true)} style={[styles.option, {borderBottomColor: colors.divider}]}><ThemedText style={styles.optionLabel}>{filters.collectionId ? collections.find(item => item.id === filters.collectionId)?.name : filters.noCollection ? 'No collection' : 'All collections'}</ThemedText><AppIcon name="chevron-right" /></Pressable>
        <FilterOption label="No collection" selected={Boolean(filters.noCollection)} onPress={() => toggleFilter('noCollection', true)} />
        <SheetLabel>Workflow status</SheetLabel>{(['inbox', 'needs-action', 'organized', 'archived'] as ScreenshotStatus[]).map(status => <FilterOption key={status} label={status} selected={filters.status === status} onPress={() => toggleFilter('status', status)} />)}
        <FilterOption label="Favorites" selected={Boolean(filters.favorite)} onPress={() => toggleFilter('favorite', true)} />
        <SheetLabel>Date added</SheetLabel><FilterOption label="Last 7 days" selected={filters.dateRange === '7d'} onPress={() => toggleFilter('dateRange', '7d')} /><FilterOption label="Last 30 days" selected={filters.dateRange === '30d'} onPress={() => toggleFilter('dateRange', '30d')} />
        {tags.length ? <><SheetLabel>Tag</SheetLabel><ScrollView horizontal showsHorizontalScrollIndicator={false}>{tags.map(tag => <Pressable key={tag} accessibilityRole="checkbox" accessibilityState={{checked: filters.tag === tag}} onPress={() => toggleFilter('tag', tag)} style={styles.tagChip}><Badge text={`#${tag}`} /></Pressable>)}</ScrollView></> : null}
        <SheetLabel>Source</SheetLabel>{(['instagram', 'tiktok', 'youtube', 'browser', 'messages', 'maps', 'shopping', 'other', 'unknown'] as ScreenshotSource[]).map(source => <FilterOption key={source} label={source} selected={filters.source === source} onPress={() => toggleFilter('source', source)} />)}
        <View style={styles.sheetActions}><SecondaryButton label="Clear all" onPress={clearFilters} style={styles.halfButton} /><SecondaryButton label="Show results" onPress={() => setFilterSheet(false)} style={styles.halfButton} /></View>
      </BottomActionSheet>

      <BottomActionSheet visible={collectionSheet} title="Choose collection" onClose={() => setCollectionSheet(false)}><TextInput accessibilityLabel="Search collections" value={collectionQuery} onChangeText={setCollectionQuery} placeholder="Search collections" placeholderTextColor={colors.textMuted} style={[styles.searchInput, {color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface}]} />{filteredCollections.map(collection => <CollectionChip key={collection.id} collection={collection} count={collectionCountById.get(collection.id) ?? 0} selected={filters.collectionId === collection.id} onPress={() => {toggleFilter('collectionId', collection.id); setCollectionSheet(false);}} />)}<FilterOption label="Show archived collections" selected={showArchivedCollections} onPress={() => setShowArchivedCollections(value => !value)} /></BottomActionSheet>

      <BottomActionSheet visible={sortSheet} title="Sort screenshots" onClose={() => setSortSheet(false)}>{([['newest', 'Newest'], ['oldest', 'Oldest'], ['updated', 'Recently updated'], ['title', 'Title']] as [Sort, string][]).map(([value, label]) => <FilterOption key={value} label={label} selected={sort === value} onPress={() => {setSort(value); setSortSheet(false);}} />)}</BottomActionSheet>
    </AppScreen>
  );
}

function ActiveFilter({label, onRemove}: {label: string; onRemove: () => void}) { const {colors} = useAppTheme(); return <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label} filter`} onPress={onRemove} style={[styles.activeChip, {backgroundColor: colors.primaryContainer}]}><ThemedText style={styles.activeLabel}>{label}</ThemedText><AppIcon name="close" size={15} color={colors.primary} /></Pressable>; }
function SheetLabel({children}: React.PropsWithChildren) { return <ThemedText style={styles.sheetLabel}>{children}</ThemedText>; }
function FilterOption({label, selected, onPress}: {label: string; selected: boolean; onPress: () => void}) { const {colors} = useAppTheme(); return <Pressable accessibilityRole="checkbox" accessibilityState={{checked: selected}} onPress={onPress} style={({pressed}) => [styles.option, {borderBottomColor: colors.divider}, pressed && styles.pressed]}><ThemedText style={styles.optionLabel}>{label}</ThemedText><AppIcon name={selected ? 'check-circle' : 'radio-button-unchecked'} color={selected ? colors.primary : colors.textMuted} /></Pressable>; }

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0}, toolbar: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: 16, marginBottom: 8}, toolButton: {flex: 1, minHeight: 48, paddingHorizontal: spacing.xs}, collectionMatches: {gap: spacing.xs, paddingHorizontal: spacing.md}, activeFilters: {gap: spacing.xs, paddingHorizontal: spacing.md, marginBottom: 8}, activeChip: {height: 48, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 4}, activeLabel: {fontSize: 12, fontWeight: '800', textTransform: 'capitalize'}, clearButton: {minHeight: 48, minWidth: 48, paddingHorizontal: spacing.sm, justifyContent: 'center'}, clearLabel: {fontSize: 12, fontWeight: '800'}, list: {gap: 1, paddingBottom: spacing.md}, emptyList: {flexGrow: 1, justifyContent: 'center'}, columns: {justifyContent: 'flex-start', gap: 1}, gridCard: {width: '33.1%', aspectRatio: 1}, sheetLabel: {...typography.label, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: spacing.xs}, option: {minHeight: 52, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, optionLabel: {fontSize: 15, fontWeight: '700', textTransform: 'capitalize'}, sheetActions: {flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.sm}, halfButton: {flex: 1}, tagChip: {minHeight: 48, justifyContent: 'center', marginRight: spacing.xs}, searchInput: {minHeight: 52, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, fontSize: 16}, pressed: {opacity: 0.65},
});
