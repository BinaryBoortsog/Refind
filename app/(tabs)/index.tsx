import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {isCollectionArchived} from '@/services/collections/collectionSimilarity';
import {ImportButton} from '@/components/ImportButton';
import {
  AppIcon,
  AppScreen,
  BottomActionSheet,
  CollectionChip,
  CompactScreenshotCard,
  EmptyState,
  InlineBanner,
  NeedsActionCard,
  PrimaryButton,
  PrivacyIndicator,
  SearchField,
  SecondaryButton,
  SectionHeader,
  ScreenshotThumbnail,
  StatusSummaryCard,
  ThemedText,
} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {actionReason} from '@/utils/actionScore';
import {homeStatusCounts} from '@/utils/viewModels';
import type {SuggestedCollection} from '@/types';

export default function Home() {
  const shots = useAppStore(state => state.screenshots);
  const collections = useAppStore(state => state.collections);
  const suggestions = useAppStore(state => state.suggestedCollections);
  const cloudEnabled = useAppStore(state => state.settings.cloudAnalysisEnabled);
  const smartCollectionsEnabled = useAppStore(state => state.settings.smartCollectionsEnabled);
  const generating = useAppStore(state => state.collectionSuggestionGenerating);
  const suggestionError = useAppStore(state => state.collectionSuggestionError);
  const acceptSuggestion = useAppStore(state => state.acceptCollectionSuggestion);
  const renameAndAccept = useAppStore(state => state.renameAndAcceptCollectionSuggestion);
  const snoozeSuggestion = useAppStore(state => state.snoozeCollectionSuggestion);
  const router = useRouter();
  const {colors} = useAppTheme();
  const [renameTarget, setRenameTarget] = useState<SuggestedCollection>();
  const [name, setName] = useState('');
  const [suggestionNotice, setSuggestionNotice] = useState<string>();
  const counts = homeStatusCounts(shots);
  const needsAction = shots.filter(item => item.status === 'needs-action').map(item => ({item, action: actionReason(item)})).sort((a, b) => b.action.score - a.action.score).slice(0, 2);
  const recent = shots.filter(item => item.status !== 'archived').slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  const visibleSuggestions = smartCollectionsEnabled ? suggestions.filter(item => item.status === 'pending').slice(0, 2) : [];
  const personalCollections = useMemo(() => collections
    .filter(collection => !isCollectionArchived(collection))
    .map(collection => ({collection, count: shots.filter(item => item.collectionId === collection.id).length}))
    .sort((a, b) => Number(Boolean(b.collection.isPinned)) - Number(Boolean(a.collection.isPinned)) || b.count - a.count)
    .slice(0, 6), [collections, shots]);

  const openRename = (suggestion: SuggestedCollection) => { setRenameTarget(suggestion); setName(suggestion.proposedName); setSuggestionNotice(undefined); };
  const saveRename = () => {
    if (!renameTarget || !name.trim()) return;
    const collection = renameAndAccept(renameTarget.id, name.trim());
    if (!collection) {
      setSuggestionNotice('That suggestion could not be created. Try a more distinct name or review your existing collections.');
      return;
    }
    setRenameTarget(undefined);
    setSuggestionNotice(undefined);
  };
  const createSuggestion = (suggestion: SuggestedCollection) => {
    if (!acceptSuggestion(suggestion.id)) setSuggestionNotice('That suggestion could not be created. Review its screenshots and existing collections, then try again.');
  };

  return (
    <AppScreen contentStyle={styles.content}>
      <View style={styles.titleBlock}>
        <ThemedText tone="muted" style={styles.date}>{new Intl.DateTimeFormat('en', {weekday: 'long', month: 'long', day: 'numeric'}).format(new Date())}</ThemedText>
        <ThemedText accessibilityRole="header" style={typography.display}>Find what you saved</ThemedText>
        <ThemedText tone="secondary" style={typography.body}>Save screenshots now. Build a library around what matters to you.</ThemedText>
      </View>

      <ImportButton />
      <ThemedText tone="muted" style={styles.shareHint}>Or share a screenshot to ReFind from another app</ThemedText>
      <SearchField onPress={() => router.push('/(tabs)/library')} />

      <View style={styles.statusGrid}>
        <StatusSummaryCard icon="inbox" label="Inbox" count={counts.inbox} onPress={() => router.push('/(tabs)/inbox')} />
        <StatusSummaryCard icon="priority-high" label="Needs Action" count={counts.needsAction} warning onPress={() => router.push({pathname: '/(tabs)/library', params: {needsAction: 'true'}})} />
        <StatusSummaryCard icon="check-circle-outline" label="Organized" count={counts.organized} onPress={() => router.push({pathname: '/(tabs)/library', params: {status: 'organized'}})} />
        <StatusSummaryCard icon="archive" label="Archived" count={counts.archived} onPress={() => router.push({pathname: '/(tabs)/library', params: {status: 'archived'}})} />
      </View>

      {personalCollections.length ? (
        <View>
          <SectionHeader title="Your collections" actionLabel="Manage" onAction={() => router.push('/collections' as never)} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.collectionList}>
            {personalCollections.map(({collection, count}) => <CollectionChip key={collection.id} collection={collection} count={count} onPress={() => router.push({pathname: '/(tabs)/library', params: {collection: collection.id}})} />)}
          </ScrollView>
        </View>
      ) : (
        <EmptyState icon="collections-bookmark" title="Your collections will appear here" body="Create one yourself, or ReFind will suggest collections as your screenshot library grows." actionLabel="Create collection" onAction={() => router.push('/collections' as never)} />
      )}

      {smartCollectionsEnabled && (visibleSuggestions.length || generating || suggestionError) ? (
        <View>
          <SectionHeader title="Suggested for you" actionLabel="See all" onAction={() => router.push('/collections/suggestions' as never)} />
          {generating ? <InlineBanner message="Looking for useful repeated themes…" /> : null}
          {suggestionError ? <InlineBanner message="Smart Collections couldn’t refresh. Your library is still available." tone="warning" /> : null}
          {suggestionNotice ? <InlineBanner message={suggestionNotice} tone="warning" actionLabel="Dismiss" onAction={() => setSuggestionNotice(undefined)} /> : null}
          {visibleSuggestions.map(suggestion => (
            <SuggestionCard key={suggestion.id} suggestion={suggestion} shots={shots.filter(item => suggestion.screenshotIds.includes(item.id))} onCreate={() => createSuggestion(suggestion)} onRename={() => openRename(suggestion)} onSnooze={() => snoozeSuggestion(suggestion.id)} />
          ))}
        </View>
      ) : null}

      {shots.length === 0 ? (
        <EmptyState icon="add-photo-alternate" title="Start your screenshot library" body="Import screenshots above, or share one to ReFind from another Android app." />
      ) : (
        <>
          <View>
            <SectionHeader title="Needs Action" actionLabel="See all" onAction={() => router.push({pathname: '/(tabs)/library', params: {needsAction: 'true'}})} />
            {needsAction.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>{needsAction.map(({item, action}) => <NeedsActionCard key={item.id} item={item} reason={action.reasons[0]} onPress={() => router.push(`/screenshot/${item.id}`)} onAction={() => router.push(`/screenshot/${item.id}`)} />)}</ScrollView> : <ThemedText tone="secondary" style={typography.body}>Nothing needs your attention right now.</ThemedText>}
          </View>
          <View>
            <SectionHeader title="Recently saved" actionLabel="View library" onAction={() => router.push('/(tabs)/library')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentList}>{recent.map(item => <CompactScreenshotCard key={item.id} style={styles.recentCard} item={item} onPress={() => router.push(`/screenshot/${item.id}`)} />)}</ScrollView>
          </View>
        </>
      )}
      <PrivacyIndicator cloudEnabled={cloudEnabled} />

      <BottomActionSheet visible={Boolean(renameTarget)} title="Name this collection" onClose={() => setRenameTarget(undefined)}>
        <ThemedText tone="secondary" style={typography.body}>Choose wording that feels natural to you. ReFind will remember it for similar suggestions.</ThemedText>
        <TextInput accessibilityLabel="Collection name" value={name} maxLength={60} onChangeText={setName} autoFocus style={[styles.nameInput, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} />
        {suggestionNotice ? <InlineBanner message={suggestionNotice} tone="warning" /> : null}
        <PrimaryButton label="Create collection" disabled={!name.trim()} onPress={saveRename} />
      </BottomActionSheet>
    </AppScreen>
  );
}

function SuggestionCard({suggestion, shots, onCreate, onRename, onSnooze}: {suggestion: SuggestedCollection; shots: ReturnType<typeof useAppStore.getState>['screenshots']; onCreate: () => void; onRename: () => void; onSnooze: () => void}) {
  const {colors} = useAppTheme();
  return <View style={[styles.suggestionCard, {backgroundColor: colors.surface, borderColor: colors.border}]}>
    <View accessible accessibilityLabel={`Suggested collection ${suggestion.proposedName}. ${suggestion.reasons[0]}`} style={styles.suggestionHeading}><View style={[styles.suggestionIcon, {backgroundColor: colors.primaryContainer}]}><AppIcon name="auto-awesome" color={colors.primary} /></View><View style={styles.suggestionCopy}><ThemedText tone="muted" style={styles.suggestionLabel}>SUGGESTED COLLECTION</ThemedText><ThemedText style={typography.sectionTitle}>{suggestion.proposedName}</ThemedText></View></View>
    <View style={styles.previewRow}>{shots.slice(0, 3).map(shot => <ScreenshotThumbnail key={shot.id} item={shot} style={styles.preview} />)}<View style={styles.previewCount}><ThemedText style={typography.cardTitle}>{suggestion.evidenceCount}</ThemedText><ThemedText tone="muted" style={typography.supporting}>screenshots</ThemedText></View></View>
    <ThemedText tone="secondary" style={typography.body}>{suggestion.reasons[0]}</ThemedText>
    <View style={styles.suggestionActions}><PrimaryButton label="Create" onPress={onCreate} style={styles.suggestionButton} /><SecondaryButton label="Rename" onPress={onRename} style={styles.suggestionButton} /><Pressable accessibilityRole="button" accessibilityLabel={`Not now for ${suggestion.proposedName}`} onPress={onSnooze} style={styles.notNow}><ThemedText style={styles.notNowLabel}>Not now</ThemedText></Pressable></View>
  </View>;
}

const styles = StyleSheet.create({
  content: {paddingTop: spacing.xs}, titleBlock: {gap: spacing.xs}, date: {fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase'}, shareHint: {fontSize: 13, textAlign: 'center', marginTop: -spacing.xs},
  statusGrid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm}, horizontalList: {paddingRight: spacing.md}, recentList: {gap: spacing.sm, paddingRight: spacing.md}, recentCard: {width: 176}, collectionList: {paddingRight: spacing.md, gap: spacing.xs},
  suggestionCard: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.sm}, suggestionHeading: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, suggestionIcon: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center'}, suggestionCopy: {flex: 1}, suggestionLabel: {fontSize: 11, fontWeight: '900', letterSpacing: 0.7}, previewRow: {height: 76, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, preview: {width: 54, height: 72, borderRadius: radii.sm}, previewCount: {paddingLeft: spacing.xs}, suggestionActions: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, suggestionButton: {flex: 1, minHeight: 48, paddingHorizontal: spacing.xs}, notNow: {minWidth: 72, minHeight: 48, alignItems: 'center', justifyContent: 'center'}, notNowLabel: {fontSize: 12, fontWeight: '800'}, nameInput: {minHeight: 52, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, fontSize: 16},
});
