import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {router} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {AppIcon, AppScreen, PrimaryButton, SecondaryButton, ThemedText} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';

const slides = [
  {icon: 'add-photo-alternate' as const, eyebrow: 'SAVE FAST', title: 'Every screenshot has a reason.', body: 'Import several at once, or share one directly to ReFind from another Android app.'},
  {icon: 'auto-awesome' as const, eyebrow: 'ORGANIZE YOUR WAY', title: 'Collections learn what matters to you.', body: 'Create your own collections or accept useful suggestions after repeated themes appear.'},
  {icon: 'phonelink-lock' as const, eyebrow: 'LOCAL FIRST', title: 'Your library stays yours.', body: 'Screenshots, collections, notes, search, and reminders work on this device. Cloud analysis is always optional.'},
];

export default function Onboarding() {
  const [index, setIndex] = useState(0);
  const [cloud, setCloud] = useState(false);
  const setSettings = useAppStore(state => state.setSettings);
  const {colors} = useAppTheme();
  const slide = slides[index];
  const finish = () => { setSettings({onboardingDone: true, cloudAnalysisEnabled: cloud}); router.replace('/(tabs)'); };

  return (
    <AppScreen scroll={false} safeBottom contentStyle={styles.screen}>
      <View style={styles.topBar}>
        <View style={[styles.brand, {backgroundColor: colors.primary}]}><ThemedText style={[styles.brandText, {color: colors.textOnAccent}]}>R</ThemedText></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Skip onboarding" onPress={finish} style={styles.skip}><ThemedText style={styles.skipLabel}>Skip</ThemedText></Pressable>
      </View>

      <View style={styles.main}>
        <View style={[styles.illustration, {backgroundColor: colors.primaryContainer}]}>
          <AppIcon name={slide.icon} size={66} color={colors.primary} />
          <View style={[styles.miniCard, {backgroundColor: colors.surface, borderColor: colors.border}]}><View style={[styles.miniImage, {backgroundColor: colors.imagePlaceholder}]} /><View style={styles.miniLines}><View style={[styles.miniLineWide, {backgroundColor: colors.textMuted}]} /><View style={[styles.miniLine, {backgroundColor: colors.border}]} /></View><AppIcon name="check-circle" color={colors.success} /></View>
        </View>
        <ThemedText style={[styles.eyebrow, {color: colors.primary}]}>{slide.eyebrow}</ThemedText>
        <ThemedText accessibilityRole="header" style={styles.title}>{slide.title}</ThemedText>
        <ThemedText tone="secondary" style={styles.body}>{slide.body}</ThemedText>
        {index === 2 ? (
          <View style={styles.privacyChoices}>
            <Choice title="Keep analysis local" body="Use private, rule-based suggestions." selected={!cloud} onPress={() => setCloud(false)} />
            <Choice title="Enable cloud analysis" body="Send one image securely for OCR and visual suggestions." selected={cloud} onPress={() => setCloud(true)} />
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <View accessibilityRole="progressbar" accessibilityValue={{min: 1, max: slides.length, now: index + 1}} accessibilityLabel={`Step ${index + 1} of ${slides.length}`} style={styles.progress}>{slides.map((_, dot) => <View key={dot} style={[styles.dot, {backgroundColor: dot === index ? colors.primary : colors.border}, dot === index && styles.activeDot]} />)}</View>
        <View style={styles.actions}>{index ? <SecondaryButton label="Back" onPress={() => setIndex(value => value - 1)} style={styles.backButton} /> : null}<PrimaryButton label={index === slides.length - 1 ? 'Start using ReFind' : 'Continue'} onPress={() => index < slides.length - 1 ? setIndex(value => value + 1) : finish()} style={styles.continueButton} /></View>
      </View>
    </AppScreen>
  );
}

function Choice({title, body, selected, onPress}: {title: string; body: string; selected: boolean; onPress: () => void}) {
  const {colors} = useAppTheme();
  return <Pressable accessibilityRole="radio" accessibilityState={{selected}} onPress={onPress} style={[styles.choice, {backgroundColor: selected ? colors.primaryContainer : colors.surface, borderColor: selected ? colors.primary : colors.border}]}><AppIcon name={selected ? 'radio-button-checked' : 'radio-button-unchecked'} color={selected ? colors.primary : colors.textMuted} /><View style={styles.choiceCopy}><ThemedText style={typography.cardTitle}>{title}</ThemedText><ThemedText tone="secondary" style={typography.supporting}>{body}</ThemedText></View></Pressable>;
}

const styles = StyleSheet.create({
  screen: {flex: 1, justifyContent: 'space-between', paddingTop: spacing.xs}, topBar: {minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'}, brand: {width: 44, height: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center'}, brandText: {fontSize: 21, fontWeight: '900'}, skip: {minWidth: 52, minHeight: 48, alignItems: 'center', justifyContent: 'center'}, skipLabel: {fontSize: 14, fontWeight: '800'},
  main: {gap: spacing.sm}, illustration: {height: 224, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center'}, miniCard: {position: 'absolute', bottom: 18, width: '82%', height: 64, borderWidth: 1, borderRadius: radii.md, padding: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, miniImage: {width: 44, height: 48, borderRadius: radii.sm}, miniLines: {flex: 1, gap: spacing.xs}, miniLineWide: {height: 6, borderRadius: 3, width: '85%'}, miniLine: {height: 5, borderRadius: 3, width: '62%'},
  eyebrow: {fontSize: 12, lineHeight: 16, fontWeight: '900', letterSpacing: 1.1}, title: {...typography.display, fontSize: 31}, body: {...typography.body, fontSize: 16}, privacyChoices: {gap: spacing.xs}, choice: {minHeight: 72, borderWidth: 1, borderRadius: radii.md, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, choiceCopy: {flex: 1},
  footer: {gap: spacing.md}, progress: {height: 20, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, dot: {width: 8, height: 8, borderRadius: 4}, activeDot: {width: 26}, actions: {flexDirection: 'row', gap: spacing.sm}, backButton: {flex: 1}, continueButton: {flex: 2},
});
