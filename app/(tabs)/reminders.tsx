import React, {useMemo, useState} from 'react';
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
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {Reminder} from '@/types';
import {ReminderGroup, reminderGroup} from '@/utils/viewModels';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';

const order: ReminderGroup[] = ['Overdue', 'Today', 'Upcoming', 'Completed'];

export default function Reminders() {
  const reminders = useAppStore(state => state.reminders);
  const shots = useAppStore(state => state.screenshots);
  const complete = useAppStore(state => state.completeReminder);
  const addReminder = useAppStore(state => state.addReminder);
  const router = useRouter();
  const {colors} = useAppTheme();
  const [snooze, setSnooze] = useState<Reminder>();
  const sections = useMemo(() => order.map(title => ({
    title,
    data: reminders.filter(reminder => reminderGroup(reminder) === title).sort((a, b) => a.at.localeCompare(b.at)),
  })).filter(section => section.data.length), [reminders]);

  const snoozeFor = (hours: number) => {
    if (!snooze) return;
    addReminder(snooze.screenshotId, new Date(Date.now() + hours * 36e5).toISOString());
    setSnooze(undefined);
  };

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <AppHeader title="Reminders" subtitle="Return to useful screenshots at the right time." />
      <SectionList
        sections={sections}
        keyExtractor={item => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, !sections.length && styles.emptyList]}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({section}) => <ThemedText accessibilityRole="header" style={[styles.sectionTitle, section.title === 'Overdue' && {color: colors.danger}]}>{section.title}</ThemedText>}
        renderItem={({item}) => {
          const shot = shots.find(candidate => candidate.id === item.screenshotId);
          if (!shot) return null;
          const group = reminderGroup(item);
          return (
            <ReminderCard
              reminder={item}
              overdue={group === 'Overdue'}
              completed={group === 'Completed'}
              shot={shot}
              onOpen={() => router.push(`/screenshot/${shot.id}`)}
              onComplete={() => complete(item.id)}
              onSnooze={() => setSnooze(item)}
            />
          );
        }}
        ListEmptyComponent={<EmptyState icon="notifications-none" title="No reminders yet" body="Open a screenshot and add a reminder when you want a nudge." actionLabel="Browse Library" onAction={() => router.push('/(tabs)/library')} />}
      />
      <BottomActionSheet visible={Boolean(snooze)} title="Snooze reminder" onClose={() => setSnooze(undefined)}>
        <SheetAction label="Later today" detail="In 3 hours" onPress={() => snoozeFor(3)} />
        <SheetAction label="Tomorrow" detail="In 24 hours" onPress={() => snoozeFor(24)} />
        <SheetAction label="Next week" detail="In 7 days" onPress={() => snoozeFor(24 * 7)} />
      </BottomActionSheet>
    </AppScreen>
  );
}

function ReminderCard({reminder, shot, overdue, completed, onOpen, onComplete, onSnooze}: {reminder: Reminder; shot: NonNullable<ReturnType<typeof useAppStore.getState>['screenshots'][number]>; overdue: boolean; completed: boolean; onOpen: () => void; onComplete: () => void; onSnooze: () => void}) {
  const {colors} = useAppTheme();
  return (
    <View style={[styles.card, {backgroundColor: colors.surface, borderColor: overdue ? colors.danger : colors.border}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${shot.title}`} onPress={onOpen} style={({pressed}) => [styles.cardMain, pressed && styles.pressed]}>
        <ScreenshotThumbnail item={shot} style={styles.image} />
        <View style={styles.cardCopy}>
          <ThemedText numberOfLines={2} style={typography.cardTitle}>{shot.title}</ThemedText>
          <ThemedText tone={overdue ? 'danger' : 'secondary'} style={styles.date}>{new Date(reminder.at).toLocaleString()}</ThemedText>
          <ThemedText tone="muted" numberOfLines={2} style={typography.supporting}>{shot.suggestedAction || 'Review this saved screenshot'}</ThemedText>
        </View>
      </Pressable>
      {!completed ? <View style={[styles.actions, {borderTopColor: colors.divider}]}><SecondaryButton label="Snooze" icon="snooze" onPress={onSnooze} style={styles.actionButton} /><SecondaryButton label="Complete" icon="done" onPress={onComplete} style={styles.actionButton} /></View> : <View style={styles.completedRow}><AppIcon name="check-circle" color={colors.success} /><ThemedText style={styles.completedLabel}>Completed</ThemedText></View>}
    </View>
  );
}

function SheetAction({label, detail, onPress}: {label: string; detail: string; onPress: () => void}) {
  const {colors} = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${detail}`} onPress={onPress} style={[styles.sheetAction, {borderBottomColor: colors.divider}]}><View><ThemedText style={styles.sheetLabel}>{label}</ThemedText><ThemedText tone="muted" style={typography.supporting}>{detail}</ThemedText></View><AppIcon name="chevron-right" /></Pressable>;
}

const styles = StyleSheet.create({
  screen: {paddingTop: spacing.xs, paddingBottom: 0}, list: {gap: spacing.sm, paddingBottom: spacing.md}, emptyList: {flexGrow: 1, justifyContent: 'center'},
  sectionTitle: {...typography.sectionTitle, marginTop: spacing.xs},
  card: {borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden'}, cardMain: {padding: spacing.sm, flexDirection: 'row', gap: spacing.sm}, image: {width: 82, height: 106, borderRadius: radii.sm}, cardCopy: {flex: 1, gap: 4}, date: {fontSize: 13, lineHeight: 18, fontWeight: '800'},
  actions: {borderTopWidth: 1, padding: spacing.xs, flexDirection: 'row', gap: spacing.xs}, actionButton: {flex: 1, minHeight: 48}, completedRow: {minHeight: 52, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, completedLabel: {fontSize: 13, fontWeight: '800'},
  sheetAction: {minHeight: 64, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, sheetLabel: {fontSize: 15, fontWeight: '800'}, pressed: {opacity: 0.65},
});
