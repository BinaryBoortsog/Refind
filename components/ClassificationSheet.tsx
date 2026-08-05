import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { CLASSIFICATION_TAXONOMY, PrimaryCategory, PRIMARY_CATEGORIES, getSecondaryCategories, getItemTypes } from '@/constants/classificationTaxonomy';
import { BottomActionSheet, AppIcon, PrimaryButton } from '@/components/ui';
import { useAppTheme } from '@/hooks/useAppTheme';
import { radii } from '@/constants/theme';

export interface ClassificationSheetProps {
  visible: boolean;
  onClose: () => void;
  initialPrimary?: string;
  initialSecondary?: string;
  initialItemType?: string;
  onSave: (classification: { primaryCategory: string; secondaryCategory: string; itemType: string }) => void;
}

export function ClassificationSheet({
  visible,
  onClose,
  initialPrimary,
  initialSecondary,
  initialItemType,
  onSave,
}: ClassificationSheetProps) {
  const { colors } = useAppTheme();

  const [primary, setPrimary] = useState<string>(initialPrimary || 'Other');
  const [secondary, setSecondary] = useState<string>(initialSecondary || 'Other');
  const [itemType, setItemType] = useState<string>(initialItemType || 'Other');

  const [step, setStep] = useState<'primary' | 'secondary' | 'item'>('primary');

  const handlePrimarySelect = (cat: string) => {
    setPrimary(cat);
    const secs = getSecondaryCategories(cat);
    const nextSec = secs.includes(secondary) ? secondary : secs[0] || 'Other';
    setSecondary(nextSec);
    const items = getItemTypes(cat, nextSec);
    const nextItem = items.includes(itemType) ? itemType : items[0] || 'Other';
    setItemType(nextItem);
    setStep('secondary');
  };

  const handleSecondarySelect = (sec: string) => {
    setSecondary(sec);
    const items = getItemTypes(primary, sec);
    const nextItem = items.includes(itemType) ? itemType : items[0] || 'Other';
    setItemType(nextItem);
    setStep('item');
  };

  const handleSave = () => {
    onSave({ primaryCategory: primary, secondaryCategory: secondary, itemType });
    onClose();
  };

  const OptionRow = ({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.option, { borderBottomColor: colors.divider }]}>
      <Text style={[styles.optionLabel, { color: colors.textPrimary }, selected && { color: colors.primary, fontWeight: '600' }]}>{label}</Text>
      {selected ? <AppIcon name="check" color={colors.primary} size={18} /> : null}
    </Pressable>
  );

  return (
    <BottomActionSheet visible={visible} title="Edit classification" onClose={onClose}>
      <View style={styles.navRow}>
        <Pressable onPress={() => setStep('primary')} style={[styles.navItem, step === 'primary' && { borderBottomColor: colors.primary }]}>
          <Text style={[styles.navText, { color: step === 'primary' ? colors.primary : colors.textMuted }]}>{primary || 'Category'}</Text>
        </Pressable>
        <AppIcon name="chevron-right" color={colors.textMuted} size={18} />
        <Pressable onPress={() => setStep('secondary')} style={[styles.navItem, step === 'secondary' && { borderBottomColor: colors.primary }]}>
          <Text style={[styles.navText, { color: step === 'secondary' ? colors.primary : colors.textMuted }]}>{secondary || 'Subcategory'}</Text>
        </Pressable>
        <AppIcon name="chevron-right" color={colors.textMuted} size={18} />
        <Pressable onPress={() => setStep('item')} style={[styles.navItem, step === 'item' && { borderBottomColor: colors.primary }]}>
          <Text style={[styles.navText, { color: step === 'item' ? colors.primary : colors.textMuted }]}>{itemType || 'Type'}</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scrollArea} showsVerticalScrollIndicator={false}>
        {step === 'primary' && PRIMARY_CATEGORIES.map(cat => (
          <OptionRow key={cat} label={cat} selected={cat === primary} onPress={() => handlePrimarySelect(cat)} />
        ))}
        {step === 'secondary' && getSecondaryCategories(primary).map(sec => (
          <OptionRow key={sec} label={sec} selected={sec === secondary} onPress={() => handleSecondarySelect(sec)} />
        ))}
        {step === 'item' && getItemTypes(primary, secondary).map(item => (
          <OptionRow key={item} label={item} selected={item === itemType} onPress={() => setItemType(item)} />
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton label="Save classification" onPress={handleSave} />
      </View>
    </BottomActionSheet>
  );
}

const styles = StyleSheet.create({
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  navItem: {
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  navText: {
    fontSize: 14,
    fontWeight: '500',
  },
  scrollArea: {
    maxHeight: 300,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionLabel: {
    fontSize: 16,
  },
  footer: {
    padding: 24,
    paddingTop: 16,
  },
});
