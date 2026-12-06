import React, {ReactNode, useState} from 'react';
import {ActivityIndicator, Alert, AppState, Linking, Pressable, StyleSheet, Switch, View} from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  InlineBanner,
  ThemedText,
} from '@/components/ui';
import {clearLocalScreenshotFiles} from '@/services/localData';
import {AppSettings} from '@/types';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {automaticScreenshotCoordinator} from '@/services/automaticScreenshots/runtime';
import type {ScreenshotMonitorState} from '@/modules/refind-screenshot-monitor';
import {buildReFindMetadataExport} from '@/services/exportData';

export default function Settings() {
  const settings = useAppStore(state => state.settings);
  const setSettings = useAppStore(state => state.setSettings);
  const clearAllData = useAppStore(state => state.clearAllData);
  const {colors} = useAppTheme();
  const [notice, setNotice] = useState<{text: string; tone: 'error' | 'warning' | 'success'; settings?: boolean}>();
  const [automaticState, setAutomaticState] = useState<ScreenshotMonitorState>();
  const [changingAutomaticImport, setChangingAutomaticImport] = useState(false);
  const automaticDetail = automaticImportDetail(settings.automaticScreenshotImportEnabled, automaticState);
  const automaticWarning = automaticImportWarning(settings.automaticScreenshotImportEnabled, automaticState);

  React.useEffect(() => {
    const refresh = () => automaticScreenshotCoordinator.getState().then(setAutomaticState).catch(() => undefined);
    refresh();
    const subscription = AppState.addEventListener('change', value => { if (value === 'active') refresh(); });
    return () => subscription.remove();
  }, []);

  const changeAutomaticImport = async (enabled: boolean) => {
    setChangingAutomaticImport(true);
    setNotice(undefined);
    try {
      if (!enabled) {
        const state = await automaticScreenshotCoordinator.disable();
        setSettings({automaticScreenshotImportEnabled: false});
        setAutomaticState(state);
        setNotice({text: 'Automatic screenshot detection is off.', tone: 'success'});
        return;
      }
      const state = await automaticScreenshotCoordinator.enable();
      setAutomaticState(state);
      if (state.photoPermission === 'full' && state.enabled) {
        setSettings({automaticScreenshotImportEnabled: true});
        const notificationsGranted = state.notificationPermission === 'granted';
        setNotice({
          text: notificationsGranted
            ? 'New screenshots will trigger a notification to save, pick a folder, or ignore.'
            : 'Automatic detection is on, but notifications are denied. Screenshots will appear in Inbox.',
          tone: notificationsGranted ? 'success' : 'warning',
          settings: !notificationsGranted,
        });
      } else {
        setSettings({automaticScreenshotImportEnabled: false});
        setNotice({
          text: state.photoPermission === 'partial'
            ? 'Selected-photo access cannot detect future screenshots. Allow full photo access.'
            : 'Photo access is required for automatic screenshot detection.',
          tone: 'warning',
          settings: state.supported,
        });
      }
    } catch {
      try {
        const state = await automaticScreenshotCoordinator.disable();
        setAutomaticState(state);
      } catch {}
      setSettings({automaticScreenshotImportEnabled: false});
      setNotice({text: 'Couldn’t change automatic screenshot detection.', tone: 'error'});
    } finally {
      setChangingAutomaticImport(false);
    }
  };

  const exportData = async () => {
    try {
      if (!FileSystem.cacheDirectory || !(await Sharing.isAvailableAsync())) throw new Error('Sharing unavailable');
      const state = useAppStore.getState();
      const path = `${FileSystem.cacheDirectory}refind-backup-${new Date().toISOString().slice(0, 10)}.json`;
      await FileSystem.writeAsStringAsync(path, JSON.stringify(buildReFindMetadataExport({
        screenshots: state.screenshots,
        collections: state.collections,
        reminders: state.reminders,
        settings: state.settings,
      }), null, 2));
      await Sharing.shareAsync(path, {mimeType: 'application/json', dialogTitle: 'Export ReFind backup'});
      setNotice({text: 'Metadata backup ready.', tone: 'success'});
    } catch {
      setNotice({text: 'Couldn’t export a backup on this device.', tone: 'error'});
    }
  };

  const deleteAll = () => Alert.alert('Delete all ReFind data?', 'This removes screenshots, folders, and reminders stored by ReFind. Your phone Gallery is never modified.', [
    {text: 'Cancel'},
    {
      text: 'Delete all',
      style: 'destructive',
      onPress: async () => {
        try {
          await automaticScreenshotCoordinator.clearHistory();
          setSettings({automaticScreenshotImportEnabled: false});
          await clearLocalScreenshotFiles();
          clearAllData();
          setNotice({text: 'All local ReFind data was deleted.', tone: 'success'});
        } catch {
          setNotice({text: 'Couldn’t delete all ReFind data.', tone: 'error'});
        } finally {
          automaticScreenshotCoordinator.getState().then(setAutomaticState).catch(() => undefined);
        }
      },
    },
  ]);

  return (
    <AppScreen contentStyle={styles.content}>
      <AppHeader title="Settings" subtitle="Local-first screenshot organizer" />
      {notice ? <InlineBanner message={notice.text} tone={notice.tone} actionLabel={notice.settings ? 'Settings' : undefined} onAction={notice.settings ? Linking.openSettings : undefined} /> : null}

      <SettingsSection title="Appearance">
        <View style={[styles.segment, {backgroundColor: colors.surfaceMuted}]}>
          {(['system', 'light', 'dark'] as AppSettings['appearance'][]).map(value => (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{selected: settings.appearance === value}} onPress={() => setSettings({appearance: value})} style={[styles.segmentOption, settings.appearance === value && {backgroundColor: colors.surface, borderColor: colors.border}]}>
              <AppIcon name={value === 'system' ? 'brightness-auto' : value === 'light' ? 'light-mode' : 'dark-mode'} size={18} color={settings.appearance === value ? colors.primary : colors.textMuted} />
              <ThemedText style={styles.segmentLabel}>{value[0].toUpperCase() + value.slice(1)}</ThemedText>
            </Pressable>
          ))}
        </View>
      </SettingsSection>

      <SettingsSection title="Screenshots">
        <SettingsRow
          icon="screenshot-monitor"
          title="Auto-detect new screenshots"
          detail={automaticDetail}
          trailing={changingAutomaticImport ? <ActivityIndicator color={colors.primary} /> : (
            <Switch
              accessibilityLabel="Auto-detect new screenshots"
              value={settings.automaticScreenshotImportEnabled}
              disabled={changingAutomaticImport || automaticState?.supported !== true}
              onValueChange={changeAutomaticImport}
              trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}}
              thumbColor={settings.automaticScreenshotImportEnabled ? colors.primary : colors.textMuted}
            />
          )}
        />
        {automaticWarning ? <InlineBanner message={automaticWarning} tone="warning" actionLabel="Settings" onAction={Linking.openSettings} /> : null}
        <View style={[styles.privacyNote, {backgroundColor: colors.surfaceMuted}]}>
          <AppIcon name="phonelink-lock" color={colors.primary} />
          <ThemedText tone="secondary" style={[typography.supporting, styles.flex]}>
            Text extraction (OCR) and links run 100% on-device. Ignoring a screenshot never deletes your Gallery original.
          </ThemedText>
        </View>
      </SettingsSection>

      <SettingsSection title="Reminders">
        <SettingsRow
          icon="notifications-none"
          title="Reminder notifications"
          detail={settings.notificationsEnabled ? 'Alerts are enabled' : 'Reminders stay in the app only'}
          trailing={
            <Switch
              accessibilityLabel="Reminder notifications"
              value={settings.notificationsEnabled}
              onValueChange={value => setSettings({notificationsEnabled: value})}
              trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}}
              thumbColor={settings.notificationsEnabled ? colors.primary : colors.textMuted}
            />
          }
        />
        <SettingsRow icon="settings-suggest" title="Android notification settings" detail="Manage system notification permissions" onPress={Linking.openSettings} />
      </SettingsSection>

      <SettingsSection title="Data">
        <SettingsRow icon="file-download" title="Export metadata" detail="Save folders, extracted text, and reminders" onPress={exportData} />
        <SettingsRow icon="delete-sweep" title="Delete all data" detail="Reset screenshots, folders, and reminders" danger onPress={deleteAll} />
      </SettingsSection>

      <ThemedText tone="muted" style={styles.about}>ReFind · v{Constants.expoConfig?.version ?? '1.0.0'}</ThemedText>
    </AppScreen>
  );
}

function automaticImportDetail(enabled: boolean, state?: ScreenshotMonitorState) {
  if (!state) return 'Checking Android photo access…';
  if (!state.supported) return 'Requires an Android development build';
  if (enabled && state.photoPermission === 'partial') return 'Paused — allow full photo access';
  if (enabled && state.photoPermission === 'denied') return 'Paused — photo access is required';
  if (enabled && !state.enabled) return 'Paused — restart automatic detection';
  if (enabled) return state.notificationPermission === 'granted' ? 'Sends a notification with Save / Folder / Ignore' : 'Saving works; notifications are denied';
  return 'Off — import or share screenshots manually';
}

function automaticImportWarning(enabled: boolean, state?: ScreenshotMonitorState) {
  if (!enabled || !state?.supported) return undefined;
  if (state.photoPermission === 'partial') return 'Allow full photo access so ReFind can detect new screenshots.';
  if (state.photoPermission === 'denied') return 'Automatic detection is paused because Android photo access is denied.';
  if (!state.enabled) return 'Turn automatic detection off and back on to restart monitoring.';
  if (state.notificationPermission !== 'granted') return 'Enable notifications so you can Save, Choose Folder, or Ignore right from alerts.';
  return undefined;
}

function SettingsSection({title, children}: React.PropsWithChildren<{title: string}>) {
  const {colors} = useAppTheme();
  return (
    <View style={styles.section}>
      <ThemedText accessibilityRole="header" tone="muted" style={styles.sectionTitle}>{title}</ThemedText>
      <View style={[styles.sectionBody, {backgroundColor: colors.surface, borderColor: colors.border}]}>{children}</View>
    </View>
  );
}

function SettingsRow({icon, title, detail, trailing, onPress, danger, disabled}: {icon: React.ComponentProps<typeof AppIcon>['name']; title: string; detail: string; trailing?: ReactNode; onPress?: () => void; danger?: boolean; disabled?: boolean}) {
  const {colors} = useAppTheme();
  const body = (
    <>
      <View style={[styles.rowIcon, {backgroundColor: danger ? colors.dangerContainer : colors.surfaceMuted}]}>
        <AppIcon name={icon} color={danger ? colors.danger : colors.primary} />
      </View>
      <View style={styles.flex}>
        <ThemedText tone={danger ? 'danger' : 'primary'} style={styles.rowTitle}>{title}</ThemedText>
        <ThemedText tone="muted" style={typography.supporting}>{detail}</ThemedText>
      </View>
      {trailing ?? (onPress ? <AppIcon name="chevron-right" /> : null)}
    </>
  );
  return (
    <Pressable accessible={Boolean(onPress)} accessibilityRole={onPress ? 'button' : undefined} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed}) => [styles.row, {borderBottomColor: colors.divider}, disabled && styles.disabled, pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {paddingTop: spacing.xs},
  section: {gap: spacing.xs},
  sectionTitle: {...typography.label, textTransform: 'uppercase', letterSpacing: 0.8, paddingLeft: spacing.xs},
  sectionBody: {borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden', paddingHorizontal: spacing.sm},
  segment: {marginVertical: spacing.sm, padding: 4, borderRadius: radii.md, flexDirection: 'row', gap: 4},
  segmentOption: {flex: 1, minHeight: 48, borderRadius: radii.sm, borderWidth: 1, borderColor: 'transparent', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4},
  segmentLabel: {fontSize: 12, fontWeight: '800'},
  row: {minHeight: 76, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  rowIcon: {width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center'},
  rowTitle: {fontSize: 15, lineHeight: 21, fontWeight: '800'},
  privacyNote: {borderRadius: radii.md, padding: spacing.sm, marginVertical: spacing.sm, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs},
  flex: {flex: 1},
  about: {textAlign: 'center', fontSize: 12, marginVertical: spacing.md},
  disabled: {opacity: 0.45},
  pressed: {opacity: 0.65},
});
