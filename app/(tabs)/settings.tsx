import React, {ReactNode, useState} from 'react';
import {ActivityIndicator, Alert, AppState, Linking, Pressable, StyleSheet, Switch, View} from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useAppStore} from '@/stores/useAppStore';
import {
  AppHeader,
  AppIcon,
  AppScreen,
  BottomActionSheet,
  InlineBanner,
  SecondaryButton,
  ThemedText,
} from '@/components/ui';
import {clearLocalScreenshotFiles} from '@/services/localData';
import {AppSettings} from '@/types';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';
import {remoteAnalysisConfigured, remoteScreenshotAnalyzer} from '@/services/analysis/remoteAnalyzer';
import {clearSupabaseLocalSession} from '@/services/supabase';
import {automaticScreenshotCoordinator} from '@/services/automaticScreenshots/runtime';
import type {ScreenshotMonitorState} from '@/modules/refind-screenshot-monitor';
import {buildReFindMetadataExport} from '@/services/exportData';
import {clearLegacyPersistedStateBackup} from '@/services/collections/collectionMigration';

export default function Settings() {
  const settings = useAppStore(state => state.settings);
  const setSettings = useAppStore(state => state.setSettings);
  const clearAllData = useAppStore(state => state.clearAllData);
  const screenshots = useAppStore(state => state.screenshots);
  const collections = useAppStore(state => state.collections);
  const suggestedCollections = useAppStore(state => state.suggestedCollections);
  const collectionFeedback = useAppStore(state => state.collectionFeedback);
  const organizationEvents = useAppStore(state => state.organizationEvents);
  const resetCollectionLearning = useAppStore(state => state.resetCollectionLearning);
  const reminders = useAppStore(state => state.reminders);
  const {colors} = useAppTheme();
  const [notice, setNotice] = useState<{text: string; tone: 'error' | 'warning' | 'success'; settings?: boolean}>();
  const [limitations, setLimitations] = useState(false);
  const [testingAnalysis, setTestingAnalysis] = useState(false);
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
        setNotice({text: 'Automatic screenshot import is off.', tone: 'success'});
        return;
      }
      const state = await automaticScreenshotCoordinator.enable();
      setAutomaticState(state);
      if (state.photoPermission === 'full' && state.enabled) {
        setSettings({automaticScreenshotImportEnabled: true});
        const notificationsGranted = state.notificationPermission === 'granted';
        setNotice({
          text: notificationsGranted
            ? 'New screenshots will be saved to your Inbox.'
            : 'Automatic import is on, but Android notifications are denied. Screenshots will still be saved.',
          tone: notificationsGranted ? 'success' : 'warning',
          settings: !notificationsGranted,
        });
      } else {
        setSettings({automaticScreenshotImportEnabled: false});
        setNotice({
          text: state.photoPermission === 'partial'
            ? 'Selected-photo access cannot detect future screenshots. Allow full photo access to enable automatic import.'
            : state.photoPermission === 'unavailable'
              ? 'Automatic screenshot import requires an Android development build.'
              : 'Photo access is required for automatic screenshot import.',
          tone: 'warning',
          settings: state.supported,
        });
      }
    } catch {
      try {
        const state = await automaticScreenshotCoordinator.disable();
        setAutomaticState(state);
      } catch {
        // The persisted opt-in still rolls back even if the native module is unavailable.
      }
      setSettings({automaticScreenshotImportEnabled: false});
      setNotice({text: 'Couldn’t change automatic screenshot import. Manual import and Share-to-ReFind still work.', tone: 'error'});
    } finally {
      setChangingAutomaticImport(false);
    }
  };

  const testAnalysis = async () => {
    const screenshot = screenshots[0];
    if (!screenshot) { setNotice({text: 'Import a JPEG, PNG, or WebP screenshot before testing analysis.', tone: 'error'}); return; }
    if (!remoteAnalysisConfigured) { setNotice({text: 'Cloud analysis endpoint is not configured in this app build.', tone: 'error'}); return; }
    setTestingAnalysis(true);
    setNotice(undefined);
    try {
      const result = await remoteScreenshotAnalyzer.analyze(screenshot.imageUri);
      setNotice({text: `Cloud analysis is working. Suggested title: “${result.suggestedTitle}”`, tone: 'success'});
    } catch (error) {
      setNotice({text: error instanceof Error ? error.message : 'Cloud analysis test failed.', tone: 'error'});
    } finally {
      setTestingAnalysis(false);
    }
  };

  const exportData = async () => {
    try {
      if (!FileSystem.cacheDirectory || !(await Sharing.isAvailableAsync())) throw new Error('Sharing unavailable');
      const path = `${FileSystem.cacheDirectory}refind-backup-${new Date().toISOString().slice(0, 10)}.json`;
      await FileSystem.writeAsStringAsync(path, JSON.stringify(buildReFindMetadataExport({
        screenshots,
        collections,
        suggestedCollections,
        collectionFeedback,
        organizationEvents,
        reminders,
        settings,
      }), null, 2));
      await Sharing.shareAsync(path, {mimeType: 'application/json', dialogTitle: 'Export ReFind backup'});
      setNotice({text: 'Backup prepared. Screenshot image files remain on this device.', tone: 'success'});
    } catch {
      setNotice({text: 'Couldn’t export a backup on this device.', tone: 'error'});
    }
  };

  const resetLearning = () => Alert.alert('Reset suggestion history?', 'This clears accepted and dismissed learning signals. Screenshots and your collections will not be deleted.', [
    {text: 'Cancel'},
    {text: 'Reset', style: 'destructive', onPress: () => {resetCollectionLearning(); setNotice({text: 'Smart Collection suggestion history was reset.', tone: 'success'});}},
  ]);

  const deleteAll = () => Alert.alert('Delete all ReFind data?', 'This removes screenshots, reminders, collections, and organization history stored by ReFind on this device.', [
    {text: 'Cancel'},
    {text: 'Delete all', style: 'destructive', onPress: async () => {
      try {
        await automaticScreenshotCoordinator.clearHistory();
        setSettings({automaticScreenshotImportEnabled: false});
        await clearLocalScreenshotFiles();
        const migrationBackupCleared = await clearLegacyPersistedStateBackup(AsyncStorage);
        const cloudSessionCleared = await clearSupabaseLocalSession();
        clearAllData();
        setNotice(migrationBackupCleared && cloudSessionCleared
          ? {text: 'All local ReFind data was deleted.', tone: 'success'}
          : {text: 'Current screenshots and records were deleted, but an older migration backup or cloud sign-in session could not be removed. Try Delete all again.', tone: 'warning'});
      } catch {
        setNotice({text: 'Couldn’t delete all ReFind data. No Gallery originals were changed.', tone: 'error'});
      } finally {
        automaticScreenshotCoordinator.getState().then(setAutomaticState).catch(() => undefined);
      }
    }},
  ]);

  return (
    <AppScreen contentStyle={styles.content}>
      <AppHeader title="Settings" subtitle="Control appearance, analysis, reminders, and local data." />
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
        <ThemedText tone="muted" style={styles.sectionHelp}>System follows your Android appearance automatically.</ThemedText>
      </SettingsSection>

      <SettingsSection title="Import">
        <SettingsRow
          icon="screenshot-monitor"
          title="Automatically import new screenshots"
          detail={automaticDetail}
          trailing={changingAutomaticImport ? <ActivityIndicator color={colors.primary} /> : <Switch
            accessibilityLabel="Automatically import new screenshots"
            accessibilityHint={automaticDetail}
            value={settings.automaticScreenshotImportEnabled}
            disabled={changingAutomaticImport || automaticState?.supported !== true}
            onValueChange={changeAutomaticImport}
            trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}}
            thumbColor={settings.automaticScreenshotImportEnabled ? colors.primary : colors.textMuted}
          />}
        />
        {automaticWarning ? <InlineBanner message={automaticWarning} tone="warning" actionLabel="Settings" onAction={Linking.openSettings} /> : null}
        <View style={[styles.privacyNote, {backgroundColor: colors.surfaceMuted}]}><AppIcon name="photo-library" color={colors.primary} /><ThemedText tone="secondary" style={[typography.supporting, styles.flex]}>Android photo access is used only to detect newly created screenshots. Camera photos are ignored, and Undo never deletes the original Gallery image.</ThemedText></View>
      </SettingsSection>

      <SettingsSection title="Analysis">
        <SettingsRow icon="auto-awesome" title="Screenshot analysis" detail={settings.cloudAnalysisEnabled ? 'Free AI analysis for new imports' : 'Local suggestions only'} trailing={<Switch accessibilityLabel="Cloud screenshot analysis" value={settings.cloudAnalysisEnabled} onValueChange={value => setSettings({cloudAnalysisEnabled: value})} trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}} thumbColor={settings.cloudAnalysisEnabled ? colors.primary : colors.textMuted} />} />
        <SettingsRow icon="network-check" title="Test cloud analysis" detail={testingAnalysis ? 'Testing authentication and OpenRouter…' : screenshots.length ? 'Analyze your most recent screenshot' : 'Import a screenshot first'} onPress={testAnalysis} disabled={testingAnalysis || !screenshots.length} trailing={testingAnalysis ? <ActivityIndicator color={colors.primary} /> : undefined} />
        <View style={[styles.privacyNote, {backgroundColor: colors.surfaceMuted}]}><AppIcon name="privacy-tip" color={colors.primary} /><ThemedText tone="secondary" style={[typography.supporting, styles.flex]}>Screenshots stay local unless analysis is enabled. When enabled, one image is sent through the configured Supabase analysis service for text and visual suggestions; provider keys never enter the app.</ThemedText></View>
      </SettingsSection>

      <SettingsSection title="Smart Collections">
        <SettingsRow icon="collections-bookmark" title="Suggest collections" detail={settings.smartCollectionsEnabled ? 'Uses repeated screenshot content and organization patterns' : 'Collection suggestions are off'} trailing={<Switch accessibilityLabel="Suggest Smart Collections" value={settings.smartCollectionsEnabled} onValueChange={value => setSettings({smartCollectionsEnabled: value})} trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}} thumbColor={settings.smartCollectionsEnabled ? colors.primary : colors.textMuted} />} />
        <SettingsRow icon="cloud-queue" title="Use cloud suggestions" detail={!settings.cloudAnalysisEnabled ? 'Enable cloud screenshot analysis first' : settings.cloudCollectionSuggestionsEnabled ? 'Selected screenshot metadata may improve grouping' : 'Local suggestions only'} disabled={!settings.cloudAnalysisEnabled || !settings.smartCollectionsEnabled} trailing={<Switch accessibilityLabel="Use cloud collection suggestions" value={settings.cloudCollectionSuggestionsEnabled} disabled={!settings.cloudAnalysisEnabled || !settings.smartCollectionsEnabled} onValueChange={value => setSettings({cloudCollectionSuggestionsEnabled: value})} trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}} thumbColor={settings.cloudCollectionSuggestionsEnabled ? colors.primary : colors.textMuted} />} />
        <ThemedText tone="muted" style={styles.sensitivityLabel}>SUGGESTION SENSITIVITY</ThemedText>
        <View style={[styles.segment, {backgroundColor: colors.surfaceMuted}]}>
          {([['conservative', 'Conservative'], ['balanced', 'Balanced'], ['more', 'More']] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{selected: settings.collectionSuggestionSensitivity === value}} onPress={() => setSettings({collectionSuggestionSensitivity: value})} style={[styles.segmentOption, settings.collectionSuggestionSensitivity === value && {backgroundColor: colors.surface, borderColor: colors.border}]}><ThemedText style={styles.segmentLabel}>{label}</ThemedText></Pressable>)}
        </View>
        <SettingsRow icon="restart-alt" title="Reset suggestion history" detail="Keep screenshots and collections" onPress={resetLearning} />
        <View style={[styles.privacyNote, {backgroundColor: colors.surfaceMuted}]}><AppIcon name="phonelink-lock" color={colors.primary} /><ThemedText tone="secondary" style={[typography.supporting, styles.flex]}>ReFind can suggest collections using screenshot titles, extracted text, tags, and your organization choices. Local suggestions stay on this device.</ThemedText></View>
        {settings.cloudCollectionSuggestionsEnabled ? <View style={[styles.privacyNote, {backgroundColor: colors.warningContainer}]}><AppIcon name="cloud-upload" color={colors.warning} /><ThemedText tone="secondary" style={[typography.supporting, styles.flex]}>For cloud suggestions, compact screenshot metadata may be sent through your configured analysis service. Images are not sent only for collection grouping.</ThemedText></View> : null}
      </SettingsSection>

      <SettingsSection title="Notifications">
        <SettingsRow icon="notifications-none" title="Local reminders" detail={settings.notificationsEnabled ? 'Reminder alerts are enabled' : 'Reminders stay in the app only'} trailing={<Switch accessibilityLabel="Local reminder notifications" value={settings.notificationsEnabled} onValueChange={value => setSettings({notificationsEnabled: value})} trackColor={{false: colors.surfaceMuted, true: colors.primaryContainer}} thumbColor={settings.notificationsEnabled ? colors.primary : colors.textMuted} />} />
        <SettingsRow icon="settings-suggest" title="Manage notifications" detail="Open Android notification settings" onPress={Linking.openSettings} />
      </SettingsSection>

      <SettingsSection title="Data">
        <SettingsRow icon="file-download" title="Export backup" detail="Export your local organization data" onPress={exportData} />
        <SettingsRow icon="file-upload" title="Import backup" detail="Not available in this build" disabled />
        <SettingsRow icon="delete-sweep" title="Delete all data" detail="Remove local screenshots and metadata" danger onPress={deleteAll} />
      </SettingsSection>

      <SettingsSection title="About">
        <SettingsRow icon="shield" title="Privacy" detail="Local-first by default" onPress={() => setLimitations(true)} />
        <SettingsRow icon="info-outline" title="Version" detail={Constants.expoConfig?.version ?? '1.0.0'} />
        <SettingsRow icon="rule" title="Current limitations" detail="What ReFind can and can’t do" onPress={() => setLimitations(true)} />
      </SettingsSection>
      <ThemedText tone="muted" style={styles.about}>ReFind · your screenshots, your library.</ThemedText>

      <BottomActionSheet visible={limitations} title="Privacy and limitations" onClose={() => setLimitations(false)}>
        <InfoLine icon="smartphone" title="Stored locally" body="Imported screenshots and organization data are kept in ReFind’s private app storage on this device." />
        <InfoLine icon="cloud-off" title="Cloud is optional" body="Collection suggestions, search, notes, favorites, and reminders work locally." />
        <InfoLine icon="visibility" title="Analysis isn’t perfect" body="Suggested titles, collections, OCR text, and actions may be inaccurate. Review important details before acting." />
        <InfoLine icon="phonelink-erase" title="No cloud sync" body="This build does not sync your screenshot library across devices." />
        <SecondaryButton label="Done" onPress={() => setLimitations(false)} />
      </BottomActionSheet>
    </AppScreen>
  );
}

function automaticImportDetail(enabled: boolean, state?: ScreenshotMonitorState) {
  if (!state) return 'Checking Android photo access…';
  if (!state.supported) return 'Requires an Android development build';
  if (enabled && state.photoPermission === 'partial') return 'Paused — allow full photo access';
  if (enabled && state.photoPermission === 'denied') return 'Paused — photo access is required';
  if (enabled && !state.enabled) return 'Paused — restart automatic import';
  if (enabled) return state.notificationPermission === 'granted' ? 'New screenshots are saved to your Inbox' : 'Saving works; notifications are unavailable';
  return 'New screenshots won’t be added automatically';
}

function automaticImportWarning(enabled: boolean, state?: ScreenshotMonitorState) {
  if (!enabled || !state?.supported) return undefined;
  if (state.photoPermission === 'partial') return 'Automatic import is paused. Allow full photo access; selected-photo access cannot detect future screenshots.';
  if (state.photoPermission === 'denied') return 'Automatic import is paused because Android photo access is denied.';
  if (!state.enabled) return 'Automatic import is paused. Turn it off and on again to restart monitoring.';
  if (state.notificationPermission !== 'granted') return 'Screenshots will still be saved, but Android notifications and Organize/Undo buttons are unavailable.';
  return undefined;
}

function SettingsSection({title, children}: React.PropsWithChildren<{title: string}>) {
  const {colors} = useAppTheme();
  return <View style={styles.section}><ThemedText accessibilityRole="header" tone="muted" style={styles.sectionTitle}>{title}</ThemedText><View style={[styles.sectionBody, {backgroundColor: colors.surface, borderColor: colors.border}]}>{children}</View></View>;
}

function SettingsRow({icon, title, detail, trailing, onPress, danger, disabled}: {icon: React.ComponentProps<typeof AppIcon>['name']; title: string; detail: string; trailing?: ReactNode; onPress?: () => void; danger?: boolean; disabled?: boolean}) {
  const {colors} = useAppTheme();
  const body = <><View style={[styles.rowIcon, {backgroundColor: danger ? colors.dangerContainer : colors.surfaceMuted}]}><AppIcon name={icon} color={danger ? colors.danger : colors.primary} /></View><View style={styles.flex}><ThemedText tone={danger ? 'danger' : 'primary'} style={styles.rowTitle}>{title}</ThemedText><ThemedText tone="muted" style={typography.supporting}>{detail}</ThemedText></View>{trailing ?? (onPress ? <AppIcon name="chevron-right" /> : null)}</>;
  return <Pressable accessible={Boolean(onPress)} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? `${title}. ${detail}` : undefined} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed}) => [styles.row, {borderBottomColor: colors.divider}, disabled && styles.disabled, pressed && styles.pressed]}>{body}</Pressable>;
}

function InfoLine({icon, title, body}: {icon: React.ComponentProps<typeof AppIcon>['name']; title: string; body: string}) { return <View style={styles.infoLine}><AppIcon name={icon} /><View style={styles.flex}><ThemedText style={typography.cardTitle}>{title}</ThemedText><ThemedText tone="secondary" style={typography.body}>{body}</ThemedText></View></View>; }

const styles = StyleSheet.create({
  content: {paddingTop: spacing.xs}, section: {gap: spacing.xs}, sectionTitle: {...typography.label, textTransform: 'uppercase', letterSpacing: 0.8, paddingLeft: spacing.xs}, sectionBody: {borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden', paddingHorizontal: spacing.sm}, sectionHelp: {paddingHorizontal: spacing.xs, paddingBottom: spacing.xs},
  segment: {marginVertical: spacing.sm, padding: 4, borderRadius: radii.md, flexDirection: 'row', gap: 4}, segmentOption: {flex: 1, minHeight: 48, borderRadius: radii.sm, borderWidth: 1, borderColor: 'transparent', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4}, segmentLabel: {fontSize: 12, fontWeight: '800'},
  sensitivityLabel: {...typography.label, letterSpacing: 0.7, marginTop: spacing.sm, paddingHorizontal: spacing.xs},
  row: {minHeight: 76, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, rowIcon: {width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center'}, rowTitle: {fontSize: 15, lineHeight: 21, fontWeight: '800'}, privacyNote: {borderRadius: radii.md, padding: spacing.sm, marginVertical: spacing.sm, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs},
  flex: {flex: 1}, about: {textAlign: 'center', fontSize: 12, marginVertical: spacing.md}, infoLine: {flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', paddingVertical: spacing.xs}, disabled: {opacity: 0.45}, pressed: {opacity: 0.65},
});
