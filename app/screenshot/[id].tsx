import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Alert,
  FlatList,
  Image,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppIcon,
  AppScreen,
  BottomActionSheet,
  CollectionChip,
  EmptyState,
  InlineBanner,
  PrimaryButton,
  ScreenshotStatusBadge,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {scheduleReminder} from '@/services/notifications';
import {automaticScreenshotCoordinator} from '@/services/automaticScreenshots/runtime';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {Collection, ScreenshotItem} from '@/types';
import {copyToClipboard} from '@/utils/clipboard';
import {isCollectionArchived, normalizeCollectionName} from '@/utils/folders';
import {extractCodesFromScreenshot, extractLinksFromScreenshot} from '@/utils/links';

type Sheet = 'edit' | 'collection' | 'create-collection' | 'reminder' | undefined;

function buildSlideIds(screenshots: ScreenshotItem[], targetId?: string): string[] {
  if (!targetId) return [];
  const target = screenshots.find(shot => shot.id === targetId);
  if (!target) return [];
  const pool = target.status === 'inbox'
    ? screenshots.filter(shot => shot.status === 'inbox')
    : target.status === 'archived'
      ? screenshots.filter(shot => shot.status === 'archived')
      : screenshots.filter(shot => shot.status !== 'inbox' && shot.status !== 'archived');
  if (!pool.some(shot => shot.id === target.id)) {
    return [target.id, ...pool.map(shot => shot.id)];
  }
  return pool.map(shot => shot.id);
}

export default function Detail() {
  const {id, pickFolder} = useLocalSearchParams<{id: string; pickFolder?: string}>();
  const screenshots = useAppStore(state => state.screenshots);
  const collections = useAppStore(state => state.collections);
  const update = useAppStore(state => state.updateScreenshot);
  const assignCollection = useAppStore(state => state.assignScreenshotToCollection);
  const removeCollection = useAppStore(state => state.removeScreenshotFromCollection);
  const createCollection = useAppStore(state => state.createCollection);
  const restoreCollection = useAppStore(state => state.restoreCollection);
  const addReminder = useAppStore(state => state.addReminder);
  const notificationsEnabled = useAppStore(state => state.settings.notificationsEnabled);
  const router = useRouter();
  const {colors} = useAppTheme();
  const insets = useSafeAreaInsets();
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();

  const [slideIds, setSlideIds] = useState<string[]>(() => buildSlideIds(screenshots, id));
  const [activeId, setActiveId] = useState<string | undefined>(id);

  useEffect(() => {
    setSlideIds(buildSlideIds(useAppStore.getState().screenshots, id));
    setActiveId(id);
  }, [id]);

  const shotById = useMemo(() => new Map(screenshots.map(shot => [shot.id, shot])), [screenshots]);
  const slides = useMemo(() => slideIds.map(sid => shotById.get(sid)).filter((s): s is ScreenshotItem => Boolean(s)), [slideIds, shotById]);
  const activeIndex = useMemo(() => {
    if (!slides.length) return 0;
    const idx = slides.findIndex(shot => shot.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [slides, activeId]);
  const item = slides[activeIndex];

  const scrollRef = useRef<ScrollView>(null);
  const pagerRef = useRef<FlatList<ScreenshotItem>>(null);
  const [sheet, setSheet] = useState<Sheet>(pickFolder === '1' ? 'collection' : undefined);
  const [hudVisible, setHudVisible] = useState(true);
  const [title, setTitle] = useState(item?.title ?? '');
  const [note, setNote] = useState(item?.userNote ?? '');
  const [collectionName, setCollectionName] = useState('');
  const [similarCollection, setSimilarCollection] = useState<Collection>();
  const [notice, setNotice] = useState<string>();
  const [textExpanded, setTextExpanded] = useState(false);

  useEffect(() => {
    if (pickFolder === '1') setSheet('collection');
  }, [pickFolder]);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setNote(item.userNote ?? '');
    setTextExpanded(false);
  }, [item?.id, item?.title, item?.userNote]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const activeFolders = useMemo(
    () => collections
      .filter(row => !isCollectionArchived(row))
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name)),
    [collections],
  );

  const detectedLinks = useMemo(() => (item ? extractLinksFromScreenshot(item) : []), [item]);
  const detectedCodes = useMemo(() => (item ? extractCodesFromScreenshot(item) : []), [item]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const heroHeight = Math.max(460, windowHeight);

  const scrollToMenu = useCallback(() => {
    scrollRef.current?.scrollTo({y: Math.max(0, heroHeight - insets.top - 28), animated: true});
  }, [heroHeight, insets.top]);

  const handleToggleHud = useCallback(() => {
    setHudVisible(visible => !visible);
  }, []);

  const handleSlideEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!windowWidth || !slides.length) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    const nextIndex = Math.min(Math.max(Math.round(offsetX / windowWidth), 0), slides.length - 1);
    const nextShot = slides[nextIndex];
    if (nextShot && nextShot.id !== activeId) {
      setActiveId(nextShot.id);
    }
  }, [windowWidth, slides, activeId]);

  const getSlideLayout = useCallback((_: ArrayLike<ScreenshotItem> | null | undefined, index: number) => ({
    length: windowWidth,
    offset: windowWidth * index,
    index,
  }), [windowWidth]);

  const renderSlide = useCallback(({item: slide}: {item: ScreenshotItem}) => (
    <FullScreenSlide
      shot={slide}
      width={windowWidth}
      height={heroHeight}
      onToggleHud={handleToggleHud}
    />
  ), [windowWidth, heroHeight, handleToggleHud]);

  if (!item) {
    return (
      <AppScreen safeBottom contentStyle={styles.missing}>
        <EmptyState icon="broken-image" title="Screenshot not found" body="It may have been removed from ReFind." actionLabel="Go back" onAction={handleBack} />
      </AppScreen>
    );
  }

  const folder = collections.find(row => row.id === item.collectionId);
  const extractedText = item.extractedText?.trim() ?? '';
  const hasLongText = extractedText.length > 220 || extractedText.split('\n').length > 6;

  const saveEdits = () => {
    update(item.id, {title: title.trim() || item.title, userNote: note.trim() || undefined});
    setSheet(undefined);
    setNotice('Details updated.');
  };

  const saveFolder = (allowSimilar = false) => {
    const result = createCollection(collectionName, {screenshotIds: [item.id], allowSimilar});
    if (!result.collection) {
      if (result.similarCollection) setSimilarCollection(result.similarCollection);
      else setNotice('Enter a unique folder name.');
      return;
    }
    setCollectionName('');
    setSimilarCollection(undefined);
    setSheet(undefined);
    setNotice(`Saved to “${result.collection.name}”.`);
  };

  const useSimilarFolder = () => {
    if (!similarCollection) return;
    if (isCollectionArchived(similarCollection)) restoreCollection(similarCollection.id);
    if (!assignCollection(item.id, similarCollection.id)) {
      setNotice('That folder could not be used.');
      return;
    }
    setCollectionName('');
    setSimilarCollection(undefined);
    setSheet(undefined);
    setNotice(`Saved to “${similarCollection.name}”.`);
  };

  const handleCopyText = async () => {
    if (!extractedText) {
      setNotice('No text detected in this screenshot.');
      return;
    }
    const ok = await copyToClipboard(extractedText);
    setNotice(ok ? 'Extracted text copied.' : 'Could not copy text.');
  };

  const handleCopyLink = async (url: string) => {
    const ok = await copyToClipboard(url);
    setNotice(ok ? 'Link copied.' : 'Could not copy link.');
  };

  const handleOpenLink = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      setNotice('Could not open link.');
    }
  };

  const handleCopyCode = async (code: string) => {
    const ok = await copyToClipboard(code);
    setNotice(ok ? `Copied ${code}` : 'Could not copy code.');
  };

  const handleSaveToLibrary = () => {
    update(item.id, {status: item.reminderAt ? 'needs-action' : 'organized', isReviewed: true});
    setNotice('Saved to Library.');
  };

  const setReminder = async (days: number) => {
    const at = new Date(Date.now() + days * 864e5);
    at.setHours(9, 0, 0, 0);
    const iso = at.toISOString();
    addReminder(item.id, iso);
    const scheduled = notificationsEnabled ? await scheduleReminder(iso, item.title) : false;
    setNotice(scheduled ? `Reminder set for ${at.toLocaleDateString()}.` : `Reminder saved for ${at.toLocaleDateString()}.`);
    setSheet(undefined);
  };

  const deleteItem = () => Alert.alert(
    'Ignore / Delete screenshot?',
    'Removes this screenshot from ReFind. Your phone Gallery original is never touched.',
    [
      {text: 'Cancel'},
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const nextFallback = slides[activeIndex + 1]?.id ?? slides[activeIndex - 1]?.id;
          const deletedId = item.id;
          await automaticScreenshotCoordinator.deleteImportedScreenshot(item);
          setSlideIds(prev => prev.filter(sid => sid !== deletedId));
          if (nextFallback) {
            setActiveId(nextFallback);
          } else {
            handleBack();
          }
        },
      },
    ],
  );

  return (
    <View style={[styles.root, {backgroundColor: colors.background}]}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        bounces
        contentContainerStyle={{paddingBottom: insets.bottom + spacing.xl}}>
        {/* Full-screen horizontally swipeable screenshot stage */}
        <View style={[styles.heroStage, {height: heroHeight}]}>
          <FlatList
            key={id}
            ref={pagerRef}
            data={slides}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            bounces={false}
            showsHorizontalScrollIndicator={false}
            keyExtractor={slide => slide.id}
            initialScrollIndex={activeIndex}
            getItemLayout={getSlideLayout}
            onScrollToIndexFailed={({index}) => {
              pagerRef.current?.scrollToOffset({offset: index * windowWidth, animated: false});
            }}
            renderItem={renderSlide}
            onMomentumScrollEnd={handleSlideEnd}
            initialNumToRender={3}
            maxToRenderPerBatch={3}
            windowSize={3}
            removeClippedSubviews={false}
          />

          {hudVisible ? (
            <>
              <View pointerEvents="box-none" style={[styles.topOverlay, {top: insets.top + 8}]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={handleBack}
                  style={({pressed}) => [styles.hudIconBtn, pressed && styles.pressed]}>
                  <AppIcon name="arrow-back" size={22} color="#FFFFFF" />
                </Pressable>

                <View style={styles.topOverlayRight}>
                  {slides.length > 1 ? (
                    <View style={styles.hudCounterChip}>
                      <Text style={styles.hudChipText}>{`${activeIndex + 1} / ${slides.length}`}</Text>
                    </View>
                  ) : null}
                  {folder ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setSheet('collection')}
                      style={({pressed}) => [styles.hudChip, pressed && styles.pressed]}>
                      <AppIcon name="folder" size={14} color="#5CAEFF" />
                      <Text numberOfLines={1} style={styles.hudChipText}>{folder.name}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={item.isFavorite ? 'Remove important' : 'Mark important'}
                    onPress={() => update(item.id, {isFavorite: !item.isFavorite})}
                    style={({pressed}) => [styles.hudIconBtn, pressed && styles.pressed]}>
                    <AppIcon
                      name={item.isFavorite ? 'star' : 'star-border'}
                      size={22}
                      color={item.isFavorite ? '#FBBF24' : '#FFFFFF'}
                    />
                  </Pressable>
                </View>
              </View>

              <View pointerEvents="box-none" style={[styles.bottomOverlay, {bottom: insets.bottom + 18}]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Scroll down to menu"
                  onPress={scrollToMenu}
                  style={({pressed}) => [styles.scrollCuePill, pressed && styles.pressed]}>
                  <AppIcon name="keyboard-arrow-down" size={18} color="#FFFFFF" />
                  <Text style={styles.scrollCueText}>Scroll for menu</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>

        {/* Scroll-down details & review menu */}
        <View style={[styles.drawer, {backgroundColor: colors.background}]}>
          <View style={[styles.drawerHandle, {backgroundColor: colors.border}]} />

          <View style={styles.headerBlock}>
            <View style={styles.titleRow}>
              <Pressable accessibilityRole="button" onPress={() => setSheet('edit')} style={styles.titleTap}>
                <ThemedText accessibilityRole="header" style={styles.title}>{item.title}</ThemedText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit title and note"
                onPress={() => setSheet('edit')}
                style={[styles.inlineEditBtn, {backgroundColor: colors.surfaceMuted}]}>
                <AppIcon name="edit" size={18} color={colors.primary} />
              </Pressable>
            </View>
            <View style={styles.chips}>
              <ScreenshotStatusBadge status={item.status} />
              {folder ? (
                <CollectionChip collection={folder} onPress={() => setSheet('collection')} />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSheet('collection')}
                  style={({pressed}) => [
                    styles.noCollection,
                    {backgroundColor: colors.surfaceMuted, borderColor: colors.border},
                    pressed && styles.pressed,
                  ]}>
                  <AppIcon name="folder-open" size={15} color={colors.primary} />
                  <ThemedText tone="secondary" style={styles.noCollectionLabel}>Choose folder</ThemedText>
                </Pressable>
              )}
            </View>
          </View>

          {item.status === 'inbox' ? (
            <View style={[styles.triageBox, {backgroundColor: colors.primaryContainer}]}>
              <ThemedText style={[styles.triageTitle, {color: colors.onPrimaryContainer}]}>
                Save to your Library?
              </ThemedText>
              <View style={styles.triageRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={handleSaveToLibrary}
                  style={({pressed}) => [styles.triagePrimary, {backgroundColor: colors.primary}, pressed && styles.pressed]}>
                  <AppIcon name="check" size={17} color={colors.textOnAccent} />
                  <ThemedText style={[styles.triagePrimaryLabel, {color: colors.textOnAccent}]}>Save</ThemedText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={deleteItem}
                  style={({pressed}) => [styles.triageSecondary, {backgroundColor: colors.surface}, pressed && styles.pressed]}>
                  <AppIcon name="delete-outline" size={17} color={colors.danger} />
                  <ThemedText style={[styles.triageSecondaryLabel, {color: colors.danger}]}>Ignore</ThemedText>
                </Pressable>
              </View>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.userNote ? 'Edit note' : 'Add a note'}
            onPress={() => setSheet('edit')}
            style={({pressed}) => [
              styles.card,
              {backgroundColor: colors.surface, borderColor: colors.border},
              pressed && styles.pressed,
            ]}>
            <View style={styles.cardHeader}>
              <View style={styles.sectionLabelRow}>
                <AppIcon name="sticky-note-2" size={15} color={colors.primary} />
                <ThemedText tone="muted" style={typography.label}>NOTE</ThemedText>
              </View>
              <ThemedText style={[styles.linkAction, {color: colors.primary}]}>
                {item.userNote ? 'Edit' : '+ Add note'}
              </ThemedText>
            </View>
            {item.userNote ? (
              <ThemedText style={styles.noteText}>{item.userNote}</ThemedText>
            ) : (
              <ThemedText tone="muted" style={styles.notePlaceholder}>
                Tap to add a quick note or context for this screenshot…
              </ThemedText>
            )}
          </Pressable>

          {detectedLinks.length ? (
            <View style={[styles.card, {backgroundColor: colors.surface, borderColor: colors.border}]}>
              <ThemedText tone="muted" style={typography.label}>LINKS</ThemedText>
              {detectedLinks.map(url => (
                <View key={url} style={[styles.linkRow, {borderColor: colors.divider}]}>
                  <ThemedText numberOfLines={2} selectable style={[styles.linkUrl, {color: colors.primary}]}>{url}</ThemedText>
                  <View style={styles.linkButtons}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleCopyLink(url)}
                      style={({pressed}) => [styles.pillBtn, {backgroundColor: colors.primaryContainer}, pressed && styles.pressed]}>
                      <AppIcon name="content-copy" size={15} color={colors.primary} />
                      <ThemedText style={[styles.pillBtnLabel, {color: colors.onPrimaryContainer}]}>Copy link</ThemedText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleOpenLink(url)}
                      style={({pressed}) => [styles.pillBtn, {backgroundColor: colors.primary}, pressed && styles.pressed]}>
                      <AppIcon name="open-in-new" size={15} color={colors.textOnAccent} />
                      <ThemedText style={[styles.pillBtnLabel, {color: colors.textOnAccent}]}>Open</ThemedText>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {detectedCodes.length ? (
            <View style={[styles.card, {backgroundColor: colors.surface, borderColor: colors.border}]}>
              <ThemedText tone="muted" style={typography.label}>CODES & TRACKING</ThemedText>
              <View style={styles.codeChips}>
                {detectedCodes.map(code => (
                  <Pressable
                    key={code}
                    accessibilityRole="button"
                    accessibilityLabel={`Copy code ${code}`}
                    onPress={() => handleCopyCode(code)}
                    style={({pressed}) => [styles.codeChip, {backgroundColor: colors.primaryContainer}, pressed && styles.pressed]}>
                    <AppIcon name="confirmation-number" size={15} color={colors.primary} />
                    <ThemedText style={[styles.codeChipText, {color: colors.onPrimaryContainer}]}>{code}</ThemedText>
                    <AppIcon name="content-copy" size={14} color={colors.primary} />
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={[styles.card, {backgroundColor: colors.surface, borderColor: colors.border}]}>
            <View style={styles.cardHeader}>
              <ThemedText tone="muted" style={typography.label}>FOLDER</ThemedText>
              <Pressable accessibilityRole="button" onPress={() => setSheet('create-collection')}>
                <ThemedText style={[styles.linkAction, {color: colors.primary}]}>+ New folder</ThemedText>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {activeFolders.map(row => (
                <CollectionChip
                  key={row.id}
                  collection={row}
                  selected={row.id === item.collectionId}
                  onPress={() => {
                    if (row.id === item.collectionId) return;
                    if (assignCollection(item.id, row.id)) setNotice(`Moved to “${row.name}”.`);
                  }}
                />
              ))}
            </ScrollView>
          </View>

          <View style={[styles.card, {backgroundColor: colors.surface, borderColor: colors.border}]}>
            <View style={styles.cardHeader}>
              <ThemedText tone="muted" style={typography.label}>EXTRACTED TEXT</ThemedText>
              {extractedText ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleCopyText}
                  style={({pressed}) => [styles.copyInlinePill, {backgroundColor: colors.primaryContainer}, pressed && styles.pressed]}>
                  <AppIcon name="content-copy" size={14} color={colors.primary} />
                  <ThemedText style={[styles.copyInlineLabel, {color: colors.onPrimaryContainer}]}>Copy</ThemedText>
                </Pressable>
              ) : null}
            </View>
            <ThemedText
              tone={extractedText ? 'secondary' : 'muted'}
              selectable
              numberOfLines={!extractedText || textExpanded ? undefined : 6}
              style={styles.extractedBody}>
              {extractedText || 'No text detected in this screenshot.'}
            </ThemedText>
            {hasLongText ? (
              <Pressable accessibilityRole="button" onPress={() => setTextExpanded(v => !v)} style={styles.expandBtn}>
                <ThemedText style={[styles.linkAction, {color: colors.primary}]}>
                  {textExpanded ? 'Show less' : 'Show full text'}
                </ThemedText>
              </Pressable>
            ) : null}
          </View>

          <View style={[styles.reminderCard, {backgroundColor: colors.surface, borderColor: colors.border}]}>
            <View style={styles.reminderCopy}>
              <View style={[styles.reminderIconWrap, {backgroundColor: colors.primaryContainer}]}>
                <AppIcon name="notifications-none" size={18} color={colors.primary} />
              </View>
              <View style={styles.reminderTextWrap}>
                <ThemedText style={styles.reminderTitle}>Reminder</ThemedText>
                <ThemedText tone="muted" numberOfLines={1} style={styles.reminderSubtitle}>
                  {item.reminderAt ? new Date(item.reminderAt).toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : 'No reminder set'}
                </ThemedText>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setSheet('reminder')}
              style={({pressed}) => [styles.reminderBtn, {backgroundColor: colors.surfaceMuted, borderColor: colors.border}, pressed && styles.pressed]}>
              <ThemedText style={[styles.reminderBtnText, {color: colors.primary}]}>
                {item.reminderAt ? 'Change' : 'Add'}
              </ThemedText>
            </Pressable>
          </View>

          <View style={[styles.dangerZone, {borderTopColor: colors.divider}]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => { update(item.id, {status: 'archived'}); setNotice('Archived.'); }}
              style={({pressed}) => [styles.footerBtn, {backgroundColor: colors.surfaceMuted, borderColor: colors.border}, pressed && styles.pressed]}>
              <AppIcon name="archive" size={17} color={colors.textSecondary} />
              <ThemedText style={[styles.footerBtnLabel, {color: colors.textSecondary}]}>Archive</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={deleteItem}
              style={({pressed}) => [styles.footerBtn, {backgroundColor: colors.dangerContainer, borderColor: colors.dangerContainer}, pressed && styles.pressed]}>
              <AppIcon name="delete-outline" size={17} color={colors.danger} />
              <ThemedText style={[styles.footerBtnLabel, {color: colors.danger}]}>Delete</ThemedText>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* Floating toast notice */}
      {notice ? (
        <View pointerEvents="box-none" style={[styles.toastWrap, {top: insets.top + 60}]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setNotice(undefined)}
            style={styles.toastPill}>
            <AppIcon name="check-circle" size={16} color="#5CAEFF" />
            <Text numberOfLines={1} style={styles.toastText}>{notice}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Bottom sheets for Edit Note/Title, Folder picker, New Folder, Reminder */}
      <BottomActionSheet visible={sheet === 'edit'} title="Edit details" onClose={() => setSheet(undefined)}>
        <Field label="Title">
          <TextInput accessibilityLabel="Screenshot title" value={title} onChangeText={setTitle} style={[styles.input, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} />
        </Field>
        <Field label="Note">
          <TextInput accessibilityLabel="Screenshot note" multiline value={note} onChangeText={setNote} placeholder="Add a note…" placeholderTextColor={colors.textMuted} style={[styles.input, styles.multiline, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} />
        </Field>
        <PrimaryButton label="Save changes" onPress={saveEdits} />
      </BottomActionSheet>

      <BottomActionSheet visible={sheet === 'collection'} title="Choose folder" onClose={() => setSheet(undefined)}>
        {activeFolders.map(row => (
          <CollectionChip
            key={row.id}
            collection={row}
            selected={row.id === item.collectionId}
            onPress={() => {
              if (assignCollection(item.id, row.id)) {
                setSheet(undefined);
                setNotice(`Saved to “${row.name}”.`);
              }
            }}
          />
        ))}
        <SecondaryButton label="Create new folder" icon="create-new-folder" onPress={() => setSheet('create-collection')} />
        {item.collectionId ? <SecondaryButton label="Remove from folder" icon="link-off" onPress={() => {removeCollection(item.id); setSheet(undefined);}} /> : null}
      </BottomActionSheet>

      <BottomActionSheet visible={sheet === 'create-collection'} title="Create folder" onClose={() => {setSheet(undefined); setSimilarCollection(undefined);}}>
        <Field label="Folder name">
          <TextInput accessibilityLabel="New folder name" value={collectionName} maxLength={60} onChangeText={value => {setCollectionName(value); setSimilarCollection(undefined);}} style={[styles.input, {color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.border}]} />
        </Field>
        {similarCollection ? <InlineBanner message={`A similar folder already exists: ${similarCollection.name}`} tone="warning" /> : null}
        {similarCollection ? (
          <>
            <PrimaryButton label={isCollectionArchived(similarCollection) ? 'Restore and use' : 'Use existing'} onPress={useSimilarFolder} />
            {normalizeCollectionName(similarCollection.name) !== normalizeCollectionName(collectionName) ? <SecondaryButton label="Create anyway" onPress={() => saveFolder(true)} /> : null}
            <SecondaryButton label="Cancel" onPress={() => {setSheet(undefined); setSimilarCollection(undefined);}} />
          </>
        ) : <PrimaryButton label="Save folder" disabled={!collectionName.trim()} onPress={() => saveFolder()} />}
      </BottomActionSheet>

      <BottomActionSheet visible={sheet === 'reminder'} title="Set reminder" onClose={() => setSheet(undefined)}>
        <SheetOption label="Tomorrow morning" onPress={() => setReminder(1)} />
        <SheetOption label="In one week" onPress={() => setReminder(7)} />
        <SheetOption label="In one month" onPress={() => setReminder(30)} />
      </BottomActionSheet>
    </View>
  );
}

const FullScreenSlide = memo(function FullScreenSlide({
  shot,
  width,
  height,
  onToggleHud,
}: {
  shot: ScreenshotItem;
  width: number;
  height: number;
  onToggleHud: () => void;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [shot.imageUri]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Full screenshot: ${shot.title}. Swipe left or right for other screenshots, or tap to toggle controls.`}
      onPress={onToggleHud}
      style={[styles.slidePage, {width, height}]}>
      {!failed && shot.imageUri ? (
        <Image
          source={{uri: shot.imageUri}}
          resizeMode="contain"
          fadeDuration={0}
          onError={() => setFailed(true)}
          style={styles.fullImage}
        />
      ) : (
        <View style={styles.heroFallback}>
          <AppIcon name="broken-image" size={40} color="#94A3B8" />
          <Text style={styles.heroFallbackText}>Image unavailable</Text>
        </View>
      )}
    </Pressable>
  );
});

function Field({label, children}: React.PropsWithChildren<{label: string}>) {
  return <View style={styles.field}><ThemedText tone="secondary" style={typography.label}>{label}</ThemedText>{children}</View>;
}

function SheetOption({label, onPress}: {label: string; onPress: () => void}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.sheetOption, {borderBottomColor: colors.divider}]}>
      <ThemedText style={styles.sheetOptionLabel}>{label}</ThemedText>
      <AppIcon name="chevron-right" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
  missing: {flex: 1, justifyContent: 'center'},
  heroStage: {
    width: '100%',
    backgroundColor: '#06090F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  slidePage: {
    backgroundColor: '#06090F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {width: '100%', height: '100%'},
  heroFallback: {alignItems: 'center', gap: spacing.xs},
  heroFallbackText: {color: '#94A3B8', fontSize: 14, fontWeight: '600'},
  topOverlay: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topOverlayRight: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: '75%'},
  hudIconBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudChip: {
    height: 36,
    maxWidth: 150,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hudCounterChip: {
    height: 36,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudChipText: {color: '#F8FAFC', fontSize: 12, fontWeight: '700'},
  bottomOverlay: {
    position: 'absolute',
    alignSelf: 'center',
  },
  scrollCuePill: {
    height: 34,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  scrollCueText: {color: '#F8FAFC', fontSize: 12, fontWeight: '700'},
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  toastPill: {
    minHeight: 36,
    maxWidth: '90%',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(92, 174, 255, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toastText: {color: '#F8FAFC', fontSize: 13, fontWeight: '700'},

  // Scroll-down details drawer
  drawer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: -22,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  drawerHandle: {width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 4},
  headerBlock: {gap: spacing.xs},
  titleRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs},
  titleTap: {flex: 1},
  title: {fontSize: 20, lineHeight: 26, fontWeight: '800'},
  inlineEditBtn: {width: 36, height: 36, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs},
  noCollection: {height: 36, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 6},
  noCollectionLabel: {fontSize: 13, fontWeight: '700'},
  triageBox: {borderRadius: radii.lg, padding: spacing.sm + 2, gap: spacing.xs + 2},
  triageTitle: {fontSize: 14, fontWeight: '700'},
  triageRow: {flexDirection: 'row', gap: spacing.xs},
  triagePrimary: {flex: 1, height: 40, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6},
  triagePrimaryLabel: {fontSize: 14, fontWeight: '700'},
  triageSecondary: {flex: 1, height: 40, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6},
  triageSecondaryLabel: {fontSize: 14, fontWeight: '700'},
  card: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.sm + 2, gap: spacing.xs + 2},
  cardHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  sectionLabelRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  linkAction: {fontSize: 13, fontWeight: '700'},
  noteText: {fontSize: 15, lineHeight: 22},
  notePlaceholder: {fontSize: 14, lineHeight: 20},
  copyInlinePill: {height: 30, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 5},
  copyInlineLabel: {fontSize: 12, fontWeight: '700'},
  linkRow: {borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs, gap: spacing.xs},
  linkUrl: {fontSize: 13, lineHeight: 19, fontWeight: '600'},
  linkButtons: {flexDirection: 'row', gap: spacing.xs},
  pillBtn: {flex: 1, height: 38, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6},
  pillBtnLabel: {fontSize: 13, fontWeight: '700'},
  codeChips: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs},
  codeChip: {minHeight: 36, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 6},
  codeChipText: {fontSize: 13, fontWeight: '800', letterSpacing: 0.3},
  extractedBody: {fontSize: 14, lineHeight: 21},
  expandBtn: {alignSelf: 'flex-start', paddingTop: 2},
  reminderCard: {borderWidth: 1, borderRadius: radii.lg, padding: spacing.sm + 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm},
  reminderCopy: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  reminderIconWrap: {width: 36, height: 36, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center'},
  reminderTextWrap: {flex: 1, gap: 1},
  reminderTitle: {fontSize: 14, fontWeight: '700'},
  reminderSubtitle: {fontSize: 12},
  reminderBtn: {height: 36, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center'},
  reminderBtnText: {fontSize: 13, fontWeight: '700'},
  dangerZone: {borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, flexDirection: 'row', gap: spacing.xs},
  footerBtn: {flex: 1, height: 42, borderWidth: 1, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6},
  footerBtnLabel: {fontSize: 14, fontWeight: '700'},
  pressed: {opacity: 0.72},
  field: {gap: spacing.xs},
  input: {minHeight: 48, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, fontSize: 15},
  multiline: {minHeight: 100, textAlignVertical: 'top'},
  sheetOption: {minHeight: 54, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  sheetOptionLabel: {fontSize: 15, fontWeight: '700'},
});
