import React from 'react';
import {View, StyleSheet} from 'react-native';
import {AppScreen, AppHeader, AppIcon, ThemedText} from '@/components/ui';
import {ImportButton} from '@/components/ImportButton';
import {typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';

export default function AddScreen() {
  const {colors} = useAppTheme();
  return (
    <AppScreen contentStyle={styles.container}>
      <AppHeader title="New Post" />
      <View style={styles.content}>
        <View style={[styles.placeholder, {backgroundColor: colors.surfaceMuted, borderColor: colors.border}]}>
          <AppIcon name="add-photo-alternate" size={64} color={colors.textMuted} />
          <ThemedText tone="secondary" style={[typography.body, {marginTop: 16, textAlign: 'center'}]}>
            Select a screenshot from your library to save and analyze it with AI.
          </ThemedText>
        </View>
        <ImportButton />
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  placeholder: {
    width: '100%',
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    padding: 32,
    marginBottom: 32,
  },
});
