import React, {memo, useCallback, useMemo, useState} from 'react';
import {Pressable, SectionList, StyleSheet, View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  BottomActionSheet,
  EmptyState,
  ScreenshotThumbnail,
  ThemedText,
} from '@/components/ui';
import {scheduleReminder} from '@/services/notifications';
import {Reminder, ScreenshotItem} from '@/types';
import {ReminderGroup, reminderGroup} from '@/utils/viewModels';
import {radii, spacing} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';

const ACTIVE_ORDER: ReminderGroup[] = ['Overdue', 'Today', 'Upcoming'];

type ReminderFilter = 'active' | 'completed';

function formatReminderTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = (d: Date) =>
    d.getFullYear() === date.getFullYear()
    && d.getMonth() === date.getMonth()
    && d.getDate() === date.getDate();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const time = date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
  if (sameDay(now)) return `Today · ${time}`;
  if (sameDay(tomorrow)) return `Tomorrow · ${time}`;
  const day = date.toLocaleDateString([], {month: 'short', day: 'numeric'});
  return `${day} · ${time}`;
}

export default function Reminders() {
  const reminders = useAppStore(state => state.reminders);
  const shots = useAppStore(state => state.screenshots);
  const notificationsEnabled = useAppStore(state => state.settings.notificationsEnabled);
  const complete = useAppStore(state => state.completeReminder);
  const addReminder = useAppStore(state => state.addReminder);
  const router = useRouter();
  const {colors} = useAppTheme();
  const [filter, setFilter] = useState<ReminderFilter>('active');
  const [snoozeTarget, setSnoozeTarget] = useState<{reminder: Reminder; title: string}>();

  const shotById = useMemo(() => {
    const map = new Map<string, ScreenshotItem>();
    for (const shot of shots) map.set(shot.id, shot);
    return map;
  }, [shots]);

  const {activeSections, completedSections, activeCount, completedCount} = useMemo(() => {
    const grouped: Record<ReminderGroup, Reminder[]> = {
      Overdue: [],
      Today: [],
      Upcoming: [],
      Completed: [],
    };
    for (const reminder of reminders) {
      if (!shotById.has(reminder.screenshotId)) continue;
      grouped[reminderGroup(reminder)].push(reminder);
    }
    for (const key of Object.keys(grouped) as ReminderGroup[]) {
      grouped[key].sort((a, b) => a.at.localeCompare(b.at));
    }
    const active = ACTIVE_ORDER
      .map(title => ({title, data: grouped[title]}))
      .filter(section => section.data.length > 0);
    const done = grouped.Completed.length
      ? [{title: 'Completed' as ReminderGroup, data: [...grouped.Completed].reverse()}]
      : [];
    return {
      activeSections: active,
      completedSections: done,
      activeCount: active.reduce((sum, s) => sum + s.data.length, 0),
      completedCount: grouped.Completed.length,
    };
  }, [reminders, shotById]);

  const sections = filter === 'active' ? activeSections : completedSections;
  const totalCount = activeCount + completedCount;

  const handleOpen = useCallback((screenshotId: string) => {
    router.push(`/screenshot/${screenshotId}`);
  }, [router]);

  const handleComplete = useCallback((reminderId: string) => {
    complete(reminderId);
  }, [complete]);

  const handleSnoozeOpen = useCallback((reminder: Reminder, title: string) => {
    setSnoozeTarget({reminder, title});
  }, []);

  const snoozeFor = useCallback((hours: number) => {
    if (!snoozeTarget) return;
    const nextAt = new Date(Date.now() + hours * 36e5).toISOString();
    addReminder(snoozeTarget.reminder.screenshotId, nextAt);
    if (notificationsEnabled) {
      void scheduleReminder(nextAt, snoozeTarget.title);
    }
    setSnoozeTarget(undefined);
  }, [addReminder, notificationsEnabled, snoozeTarget]);

  const renderItem = useCallback(({item}: {item: Reminder}) => {
    const shot = shotById.get(item.screenshotId);
    if (!shot) return null;
    const group = reminderGroup(item);
    return (
      <ReminderCard
        reminder={item}
        shot={shot}
        group={group}
        onOpen={handleOpen}
        onComplete={handleComplete}
        onSnooze={handleSnoozeOpen}
      />
    );
  }, [shotById, handleOpen, handleComplete, handleSnoozeOpen]);

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <AppHeader title="Reminders" />
      {totalCount > 0 ? (
        <View style={styles.filterRow}>
          <FilterPill
            label="Active"
            count={activeCount}
            selected={filter === 'active'}
            onPress={() => setFilter('active')}
          />
          <FilterPill
            label="Done"
            count={completedCount}
            selected={filter === 'completed'}
            onPress={() => setFilter('completed')}
          />
        </View>
      ) : null}
      <SectionList
        sections={sections}
        keyExtractor={item => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, !sections.length && styles.emptyList]}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({section}) =>
          filter === 'active' && activeSections.length > 1 ? (
            <ThemedText
              accessibilityRole="header"
              style={[
                styles.sectionTitle,
                {color: section.title === 'Overdue' ? colors.danger : colors.textSecondary},
              ]}>
              {section.title}
            </ThemedText>
          ) : null
        }
        renderItem={renderItem}
        ListEmptyComponent={
          totalCount === 0 ? (
            <EmptyState
              icon="notifications-none"
              title="No reminders yet"
              body="Open a screenshot and add a reminder when you want a nudge later."
              actionLabel="Browse Library"
              onAction={() => router.push('/(tabs)')}
            />
          ) : filter === 'active' ? (
            <EmptyState
              icon="done-all"
              title="All caught up"
              body="No active reminders right now."
              actionLabel="View Done"
              onAction={() => setFilter('completed')}
            />
          ) : (
            <EmptyState
              icon="history"
              title="Nothing completed yet"
              body="Reminders you finish will appear here."
            />
          )
        }
      />
      <BottomActionSheet
        visible={Boolean(snoozeTarget)}
        title="Snooze reminder"
        onClose={() => setSnoozeTarget(undefined)}>
        <SheetAction icon="schedule" label="Later today" detail="In 3 hours" onPress={() => snoozeFor(3)} />
        <SheetAction icon="today" label="Tomorrow" detail="In 24 hours" onPress={() => snoozeFor(24)} />
        <SheetAction icon="date-range" label="Next week" detail="In 7 days" onPress={() => snoozeFor(24 * 7)} />
      </BottomActionSheet>
    </AppScreen>
  );
}

function FilterPill({
  label,
  count,
  selected,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  const {colors} = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      onPress={onPress}
      style={({pressed}) => [
        styles.filterPill,
        {
          backgroundColor: selected ? colors.primary : colors.surfaceMuted,
          borderColor: selected ? colors.primary : colors.border,
        },
        pressed && styles.pressed,
      ]}>
      <ThemedText
        style={[
          styles.filterLabel,
          {color: selected ? colors.textOnAccent : colors.textSecondary},
        ]}>
        {label}
      </ThemedText>
      {count > 0 ? (
        <View
          style={[
            styles.countPill,
            {backgroundColor: selected ? 'rgba(255,255,255,0.22)' : colors.surface},
          ]}>
          <ThemedText
            style={[
              styles.countText,
              {color: selected ? colors.textOnAccent : colors.textSecondary},
            ]}>
            {count}
          </ThemedText>
        </View>
      ) : null}
    </Pressable>
  );
}

const ReminderCard = memo(function ReminderCard({
  reminder,
  shot,
  group,
  onOpen,
  onComplete,
  onSnooze,
}: {
  reminder: Reminder;
  shot: ScreenshotItem;
  group: ReminderGroup;
  onOpen: (screenshotId: string) => void;
  onComplete: (reminderId: string) => void;
  onSnooze: (reminder: Reminder, title: string) => void;
}) {
  const {colors} = useAppTheme();
  const overdue = group === 'Overdue';
  const today = group === 'Today';
  const completed = group === 'Completed';

  const statusBg = overdue
    ? colors.dangerContainer
    : today
      ? colors.primaryContainer
      : completed
        ? colors.successContainer
        : colors.surfaceMuted;

  const statusFg = overdue
    ? colors.danger
    : today
      ? colors.onPrimaryContainer
      : completed
        ? colors.success
        : colors.textSecondary;

  const statusIcon = overdue
    ? 'error-outline'
    : today
      ? 'today'
      : completed
        ? 'check-circle'
        : 'schedule';

  const formatted = formatReminderTime(reminder.at);
  const statusText = overdue
    ? `Overdue · ${formatted}`
    : completed
      ? `Done · ${formatted}`
      : formatted;
  const note = shot.suggestedAction || shot.summary;

  return (
    <View style={[styles.card, {backgroundColor: colors.surface, borderColor: colors.border}]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${shot.title}`}
        onPress={() => onOpen(shot.id)}
        style={({pressed}) => [styles.cardMain, pressed && styles.pressed]}>
        <ScreenshotThumbnail
          item={shot}
          style={[styles.image, {backgroundColor: colors.surfaceMuted}]}
        />
        <View style={styles.cardCopy}>
          <View style={[styles.statusPill, {backgroundColor: statusBg}]}>
            <AppIcon name={statusIcon} size={13} color={statusFg} />
            <ThemedText numberOfLines={1} style={[styles.statusText, {color: statusFg}]}>
              {statusText}
            </ThemedText>
          </View>
          <ThemedText numberOfLines={2} style={styles.title}>
            {shot.title}
          </ThemedText>
          {note ? (
            <ThemedText tone="muted" numberOfLines={1} style={styles.note}>
              {note}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      {!completed ? (
        <View style={[styles.actions, {borderTopColor: colors.divider}]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Snooze ${shot.title}`}
            onPress={() => onSnooze(reminder, shot.title)}
            style={({pressed}) => [
              styles.pillAction,
              styles.snoozeAction,
              {backgroundColor: colors.surfaceMuted},
              pressed && styles.pressed,
            ]}>
            <AppIcon name="snooze" size={16} color={colors.textSecondary} />
            <ThemedText style={[styles.pillActionText, {color: colors.textSecondary}]}>
              Snooze
            </ThemedText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Mark ${shot.title} done`}
            onPress={() => onComplete(reminder.id)}
            style={({pressed}) => [
              styles.pillAction,
              styles.doneAction,
              {backgroundColor: colors.primary},
              pressed && styles.pressed,
            ]}>
            <AppIcon name="check" size={16} color={colors.textOnAccent} />
            <ThemedText style={[styles.pillActionText, {color: colors.textOnAccent}]}>
              Done
            </ThemedText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

function SheetAction({
  icon,
  label,
  detail,
  onPress,
}: {
  icon: 'schedule' | 'today' | 'date-range';
  label: string;
  detail: string;
  onPress: () => void;
}) {
  const {colors} = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${detail}`}
      onPress={onPress}
      style={({pressed}) => [
        styles.sheetAction,
        {borderBottomColor: colors.divider},
        pressed && styles.pressed,
      ]}>
      <View style={styles.sheetLeft}>
        <View style={[styles.sheetIconWrap, {backgroundColor: colors.primaryContainer}]}>
          <AppIcon name={icon} size={18} color={colors.primary} />
        </View>
        <View>
          <ThemedText style={styles.sheetLabel}>{label}</ThemedText>
          <ThemedText tone="muted" style={styles.sheetDetail}>
            {detail}
          </ThemedText>
        </View>
      </View>
      <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0, gap: spacing.xs},
  filterRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  filterPill: {
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterLabel: {fontSize: 13, fontWeight: '700'},
  countPill: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {fontSize: 11, fontWeight: '800'},
  list: {gap: spacing.xs + 2, paddingBottom: spacing.lg},
  emptyList: {flexGrow: 1, justifyContent: 'center'},
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: spacing.xs,
    marginBottom: 2,
  },
  card: {borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden'},
  cardMain: {padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  image: {width: 64, height: 84, borderRadius: radii.sm},
  cardCopy: {flex: 1, gap: 5},
  statusPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  statusText: {fontSize: 12, fontWeight: '700'},
  title: {fontSize: 15, lineHeight: 20, fontWeight: '700'},
  note: {fontSize: 12, lineHeight: 16},
  actions: {
    borderTopWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    gap: spacing.xs,
  },
  pillAction: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  snoozeAction: {flex: 1},
  doneAction: {flex: 1},
  pillActionText: {fontSize: 13, fontWeight: '700'},
  sheetAction: {
    minHeight: 60,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetLeft: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  sheetIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetLabel: {fontSize: 15, fontWeight: '700'},
  sheetDetail: {fontSize: 12, marginTop: 1},
  pressed: {opacity: 0.72},
});
