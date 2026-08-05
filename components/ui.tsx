import React, {PropsWithChildren, ReactNode, memo, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  ImageStyle,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import {MaterialIcons} from '@expo/vector-icons';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Collection, ScreenshotItem, ScreenshotStatus} from '@/types';
import {componentHeights, iconSizes, radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';


type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

export function AppIcon({name, size = iconSizes.md, color}: {name: IconName; size?: number; color?: string}) {
  const theme = useAppTheme();
  return <MaterialIcons name={name} size={size} color={color ?? theme.colors.textSecondary} />;
}

export function ThemedText({children, style, tone = 'primary', ...props}: PropsWithChildren<{style?: StyleProp<TextStyle>; tone?: 'primary' | 'secondary' | 'muted' | 'danger'}> & React.ComponentProps<typeof Text>) {
  const {colors} = useAppTheme();
  const color = tone === 'primary' ? colors.textPrimary : tone === 'secondary' ? colors.textSecondary : tone === 'danger' ? colors.danger : colors.textMuted;
  return <Text {...props} style={[{color}, style]}>{children}</Text>;
}

export function AppScreen({children, scroll = true, safeBottom = false, contentStyle}: PropsWithChildren<{scroll?: boolean; safeBottom?: boolean; contentStyle?: StyleProp<ViewStyle>}>) {
  const {colors} = useAppTheme();
  const content = <View style={[styles.screenContent, !scroll && styles.fill, contentStyle]}>{children}</View>;
  return (
    <SafeAreaView edges={safeBottom ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']} style={[styles.safeArea, {backgroundColor: colors.background}]}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.screenContent, contentStyle]}>{children}</ScrollView> : content}
    </SafeAreaView>
  );
}

export function AppHeader({title, subtitle, action}: {title: string; subtitle?: string; action?: ReactNode}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerCopy}>
        <ThemedText accessibilityRole="header" style={typography.screenTitle}>{title}</ThemedText>
        {subtitle ? <ThemedText tone="secondary" style={typography.body}>{subtitle}</ThemedText> : null}
      </View>
      {action}
    </View>
  );
}

export function SectionHeader({title, actionLabel, onAction}: {title: string; actionLabel?: string; onAction?: () => void}) {
  return (
    <View style={styles.sectionHeader}>
      <ThemedText accessibilityRole="header" style={typography.sectionTitle}>{title}</ThemedText>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={({pressed}) => [styles.textAction, pressed && styles.pressed]}>
          <ThemedText style={styles.textActionLabel}>{actionLabel}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

type ButtonProps = {label: string; onPress: () => void; icon?: IconName; disabled?: boolean; loading?: boolean; accessibilityHint?: string; style?: StyleProp<ViewStyle>};

export function PrimaryButton({label, onPress, icon, disabled, loading, accessibilityHint, style}: ButtonProps) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint} disabled={disabled || loading} onPress={onPress} style={({pressed}) => [styles.button, {backgroundColor: colors.primary}, (disabled || loading) && styles.disabled, pressed && styles.pressed, style]}>
      {loading ? <ActivityIndicator color={colors.textOnAccent} /> : icon ? <AppIcon name={icon} color={colors.textOnAccent} /> : null}
      <Text style={[styles.buttonLabel, {color: colors.textOnAccent}]}>{loading ? `${label}…` : label}</Text>
    </Pressable>
  );
}

export function AccentButton(props: ButtonProps) {
  const {colors} = useAppTheme();
  return <PrimaryButton {...props} style={[{backgroundColor: colors.accent}, props.style]} />;
}

export function SecondaryButton({label, onPress, icon, disabled, loading, accessibilityHint, style}: ButtonProps) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint} disabled={disabled || loading} onPress={onPress} style={({pressed}) => [styles.button, {backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1}, (disabled || loading) && styles.disabled, pressed && styles.pressed, style]}>
      {loading ? <ActivityIndicator color={colors.primary} /> : icon ? <AppIcon name={icon} color={colors.primary} /> : null}
      <ThemedText style={styles.secondaryButtonLabel}>{loading ? `${label}…` : label}</ThemedText>
    </Pressable>
  );
}

export function IconButton({icon, label, onPress, selected, badge}: {icon: IconName; label: string; onPress: () => void; selected?: boolean; badge?: number}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}} onPress={onPress} hitSlop={4} style={({pressed}) => [styles.iconButton, selected && {backgroundColor: colors.primaryContainer}, pressed && styles.pressed]}>
      <AppIcon name={icon} color={selected ? colors.primary : colors.textSecondary} />
      {badge ? <View style={[styles.iconBadge, {backgroundColor: colors.danger}]}><Text style={styles.iconBadgeText}>{badge > 99 ? '99+' : badge}</Text></View> : null}
    </Pressable>
  );
}

export function SearchField({value, onChangeText, onPress, placeholder = 'Search screenshots'}: {value?: string; onChangeText?: (value: string) => void; onPress?: () => void; placeholder?: string}) {
  const {colors} = useAppTheme();
  const inner = (
    <View style={[styles.search, {backgroundColor: colors.surface, borderColor: colors.border}]}>
      <AppIcon name="search" color={colors.textMuted} />
      {onPress ? <ThemedText tone="muted" style={styles.searchPlaceholder}>{placeholder}</ThemedText> : (
        <TextInput accessibilityLabel={placeholder} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.textMuted} style={[styles.searchInput, {color: colors.textPrimary}]} returnKeyType="search" />
      )}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={placeholder} onPress={onPress} style={({pressed}) => [pressed && styles.pressed]}>{inner}</Pressable> : inner;
}

export function StatusSummaryCard({icon, label, count, onPress, warning}: {icon: IconName; label: string; count: number; onPress: () => void; warning?: boolean}) {
  const {colors} = useAppTheme();
  const tint = warning ? colors.warning : colors.primary;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${count}`} onPress={onPress} style={({pressed}) => [styles.statusSummary, {backgroundColor: colors.surface, borderColor: colors.border}, pressed && styles.cardPressed]}>
      <View style={[styles.statusIcon, {backgroundColor: warning ? colors.warningContainer : colors.primaryContainer}]}><AppIcon name={icon} color={tint} /></View>
      <View><ThemedText style={styles.statusCount}>{count}</ThemedText><ThemedText tone="secondary" style={styles.statusLabel}>{label}</ThemedText></View>
    </Pressable>
  );
}

export function PrivacyIndicator({cloudEnabled}: {cloudEnabled: boolean}) {
  const {colors} = useAppTheme();
  return (
    <View accessibilityLabel={`Screenshots are stored on this device. Cloud analysis ${cloudEnabled ? 'enabled' : 'disabled'}.`} style={[styles.privacyRow, {backgroundColor: colors.surfaceMuted}]}>
      <AppIcon name={cloudEnabled ? 'cloud-done' : 'phonelink-lock'} color={colors.primary} />
      <View style={styles.fill}><ThemedText style={styles.privacyTitle}>Screenshots are stored on this device</ThemedText><ThemedText tone="muted" style={typography.supporting}>{cloudEnabled ? 'Cloud analysis is on for new imports' : 'Cloud analysis is off'}</ThemedText></View>
    </View>
  );
}

export const SearchBar = ({value, onChange}: {value: string; onChange: (value: string) => void}) => <SearchField value={value} onChangeText={onChange} />;

export function CollectionChip({collection, selected, onPress, count}: {collection: Collection; selected?: boolean; onPress?: () => void; count?: number}) {
  const {colors} = useAppTheme();
  const tokenColors: Record<string, string> = {primary: colors.primary, accent: colors.accent, success: colors.success, warning: colors.warning, danger: colors.danger};
  const dotColor = collection.colorToken?.startsWith('#') ? collection.colorToken : tokenColors[collection.colorToken || 'primary'] || colors.primary;
  const content = (
    <>
      <View style={[styles.collectionDot, {backgroundColor: dotColor}]} />
      <Text numberOfLines={1} style={[styles.chipLabel, {color: selected ? colors.onPrimaryContainer : colors.textPrimary}]}>{collection.name}</Text>
      {count != null ? <Text style={[styles.chipCount, {color: colors.textMuted}]}>{count}</Text> : null}
    </>
  );
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${collection.name}${count == null ? '' : `, ${count} screenshots`}`} accessibilityState={{selected}} onPress={onPress} disabled={!onPress} style={({pressed}) => [styles.chip, {backgroundColor: selected ? colors.primaryContainer : colors.surface, borderColor: selected ? colors.primary : colors.border}, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

export const Chip = CollectionChip;

const statusMeta: Record<ScreenshotStatus, {label: string; icon: IconName}> = {
  inbox: {label: 'Inbox', icon: 'inbox'},
  'needs-action': {label: 'Needs Action', icon: 'priority-high'},
  organized: {label: 'Organized', icon: 'check-circle-outline'},
  archived: {label: 'Archived', icon: 'archive'},
};

export function ScreenshotStatusBadge({status}: {status: ScreenshotStatus}) {
  const {colors} = useAppTheme();
  const meta = statusMeta[status];
  const warning = status === 'inbox';
  return (
    <View accessibilityLabel={`Status: ${meta.label}`} style={[styles.badge, {backgroundColor: warning ? colors.warningContainer : colors.successContainer}]}>
      <AppIcon name={meta.icon} size={14} color={warning ? colors.warning : colors.success} />
      <Text style={[styles.badgeLabel, {color: warning ? colors.warning : colors.success}]}>{meta.label}</Text>
    </View>
  );
}

export function Badge({text, color}: {text: string; color?: string}) {
  const {colors} = useAppTheme();
  return <View style={[styles.badge, {backgroundColor: colors.surfaceMuted}]}><Text style={[styles.badgeLabel, {color: color ?? colors.textSecondary}]}>{text}</Text></View>;
}

export function ReasonBadge({reason}: {reason: string}) {
  const {colors} = useAppTheme();
  return <View style={[styles.reasonBadge, {backgroundColor: colors.warningContainer}]}><AppIcon name="priority-high" size={15} color={colors.warning} /><Text numberOfLines={1} style={[styles.reasonLabel, {color: colors.warning}]}>{reason}</Text></View>;
}

export function SourceBadge({source}: {source: string}) {
  const {colors} = useAppTheme();
  return <View style={[styles.badge, {backgroundColor: colors.surfaceMuted}]}><AppIcon name="link" size={14} /><ThemedText tone="secondary" style={styles.badgeLabel}>{source === 'unknown' ? 'Source unknown' : source}</ThemedText></View>;
}

export function ScreenshotThumbnail({item, style, accessibilityLabel, resizeMode = 'cover'}: {item: ScreenshotItem; style?: StyleProp<ImageStyle>; accessibilityLabel?: string; resizeMode?: 'cover' | 'contain'}) {
  const {colors} = useAppTheme();
  const [failed, setFailed] = useState(false);
  if (failed || !item.imageUri) {
    return <View accessibilityLabel="Screenshot image unavailable" style={[styles.thumbnailFallback, {backgroundColor: colors.imagePlaceholder}, style]}><AppIcon name="broken-image" size={32} /><ThemedText tone="muted" style={typography.supporting}>Image unavailable</ThemedText></View>;
  }
  return <Image accessibilityLabel={accessibilityLabel ?? `Screenshot: ${item.title}`} source={{uri: item.thumbnailUri ?? item.imageUri}} onError={() => setFailed(true)} resizeMode={resizeMode} style={[styles.thumbnail, {backgroundColor: colors.imagePlaceholder}, style]} />;
}

export function CompactScreenshotCard({item, onPress, style, collection}: {item: ScreenshotItem; onPress: () => void; style?: StyleProp<ViewStyle>; collection?: Collection | null}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.title}`} accessibilityHint={`${collection?.name ?? 'No collection'} screenshot`} onPress={onPress} style={({pressed}) => [styles.compactCard, {backgroundColor: colors.surface, borderColor: colors.border}, pressed && styles.cardPressed, style]}>
      <ScreenshotThumbnail item={item} style={styles.compactImage} />
      <View style={styles.compactBody}>
        <ThemedText numberOfLines={2} style={typography.cardTitle}>{item.title}</ThemedText>
        <View style={styles.metadataRow}>
          {collection ? <CollectionChip collection={collection} /> : <Badge text="No collection" />}
          {item.isFavorite ? <AppIcon name="star" color={colors.warning} size={18} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

export function ScreenshotListItem({item, onPress, selected, onSelect, collection}: {item: ScreenshotItem; onPress: () => void; selected?: boolean; onSelect?: () => void; collection?: Collection | null}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${selected ? 'Selected. ' : ''}${item.title}`} accessibilityState={{selected}} onLongPress={onSelect} onPress={selected && onSelect ? onSelect : onPress} style={({pressed}) => [styles.listCard, {backgroundColor: selected ? colors.primaryContainer : colors.surface, borderColor: selected ? colors.primary : colors.border}, pressed && styles.cardPressed]}>
      <ScreenshotThumbnail item={item} style={styles.listImage} />
      <View style={styles.listBody}>
        <ThemedText numberOfLines={2} style={typography.cardTitle}>{item.title}</ThemedText>
        <View style={styles.metadataRow}>{collection ? <CollectionChip collection={collection} /> : <Badge text="No collection" />}<ScreenshotStatusBadge status={item.status} /></View>
      </View>
      {selected ? <AppIcon name="check-circle" color={colors.primary} /> : <AppIcon name="chevron-right" />}
    </Pressable>
  );
}

export function NeedsActionCard({item, reason, onPress, onAction}: {item: ScreenshotItem; reason: string; onPress: () => void; onAction: () => void}) {
  const {colors} = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}. Needs action: ${reason}`} onPress={onPress} style={({pressed}) => [styles.needsCard, {backgroundColor: colors.surface, borderColor: colors.border}, pressed && styles.cardPressed]}>
      <ScreenshotThumbnail item={item} style={styles.needsImage} />
      <View style={styles.needsBody}>
        <ReasonBadge reason={reason} />
        <ThemedText numberOfLines={2} style={typography.cardTitle}>{item.title}</ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel={`Review ${item.title}`} onPress={event => {event.stopPropagation(); onAction();}} style={({pressed}) => [styles.inlineAction, pressed && styles.pressed]}>
          <ThemedText style={[styles.inlineActionLabel, {color: colors.primary}]}>Review</ThemedText><AppIcon name="arrow-forward" size={18} color={colors.primary} />
        </Pressable>
      </View>
    </Pressable>
  );
}

export function InboxReviewCard({item, onOpen, onAccept, onChangeCollection, onCreateCollection, onOrganizeLater, onFavorite, onMore, selectionMode, selected, onToggle, assignedCollection, pendingSuggestionName, suggestedExistingName}: {item: ScreenshotItem; onOpen: () => void; onAccept: () => void; onChangeCollection: () => void; onCreateCollection?: () => void; onOrganizeLater?: () => void; onFavorite: () => void; onMore: () => void; selectionMode?: boolean; selected?: boolean; onToggle?: () => void; assignedCollection?: Collection | null; pendingSuggestionName?: string; suggestedExistingName?: string}) {
  const {colors} = useAppTheme();
  const suggestionName = suggestedExistingName || pendingSuggestionName || item.suggestedCollectionName;
  const suggestionReason = item.collectionSuggestionReason || (pendingSuggestionName ? item.collectionSuggestionReason : undefined);
  const acceptLabel = suggestionName ? 'Accept and organize' : 'Organize';
  return (
    <View style={[styles.reviewCard, {backgroundColor: selected ? colors.primaryContainer : colors.surface, borderColor: selected ? colors.primary : colors.border}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${selected ? 'Selected. ' : ''}${item.title}`} accessibilityState={{selected}} onPress={selectionMode ? onToggle : onOpen} onLongPress={onToggle} style={({pressed}) => [styles.reviewMain, pressed && styles.pressed]}>
        <ScreenshotThumbnail item={item} style={styles.reviewImage} />
        <View style={styles.reviewCopy}>
          <ThemedText numberOfLines={2} style={typography.cardTitle}>{item.title}</ThemedText>
          <ThemedText tone="muted" style={typography.supporting}>{suggestionName ? 'Suggested collection' : 'Collection'}</ThemedText>
          {assignedCollection ? <CollectionChip collection={assignedCollection} onPress={selectionMode ? undefined : onChangeCollection} /> : suggestionName ? <Pressable accessibilityRole="button" accessibilityLabel={`Suggested collection ${suggestionName}. Change collection`} disabled={selectionMode} onPress={onChangeCollection} style={[styles.suggestionPill, {backgroundColor: colors.primaryContainer}]}><AppIcon name="auto-awesome" size={16} color={colors.primary} /><ThemedText numberOfLines={1} style={styles.suggestionPillText}>{suggestionName}</ThemedText></Pressable> : <Pressable accessibilityRole="button" accessibilityLabel="Choose collection" disabled={selectionMode} onPress={onChangeCollection}><Badge text="No collection" /></Pressable>}
          {suggestionReason ? <ThemedText tone="secondary" numberOfLines={2} style={typography.supporting}>{suggestionReason}</ThemedText> : null}
          {!selectionMode && !assignedCollection && onCreateCollection ? <Pressable accessibilityRole="button" accessibilityLabel="Create a new collection" onPress={onCreateCollection} style={styles.smallTextAction}><ThemedText style={[styles.smallTextActionLabel, {color: colors.primary}]}>Create collection</ThemedText></Pressable> : null}
        </View>
        {selectionMode ? <AppIcon name={selected ? 'check-circle' : 'radio-button-unchecked'} color={selected ? colors.primary : colors.textMuted} /> : null}
      </Pressable>
      {!selectionMode ? (
        <View style={[styles.reviewActions, {borderTopColor: colors.divider}]}>
          <Pressable accessibilityRole="button" accessibilityLabel={item.isFavorite ? 'Remove favorite' : 'Add favorite'} onPress={onFavorite} style={styles.reviewIconAction}><AppIcon name={item.isFavorite ? 'star' : 'star-border'} color={item.isFavorite ? colors.warning : colors.textSecondary} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="More screenshot actions" onPress={onMore} style={styles.reviewIconAction}><AppIcon name="more-horiz" /></Pressable>
          {onOrganizeLater ? <Pressable accessibilityRole="button" accessibilityLabel="Organize later" onPress={onOrganizeLater} style={styles.reviewIconAction}><AppIcon name="schedule" /></Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`${acceptLabel} ${item.title}`} onPress={onAccept} style={({pressed}) => [styles.acceptAction, {backgroundColor: colors.primary}, pressed && styles.pressed]}><AppIcon name="check" color={colors.textOnAccent} size={18} /><Text style={[styles.acceptLabel, {color: colors.textOnAccent}]}>{acceptLabel}</Text></Pressable>
        </View>
      ) : null}
    </View>
  );
}

export function ScreenshotCard({item, onPress, compact}: {item: ScreenshotItem; onPress: () => void; compact?: boolean}) {
  return compact ? <CompactScreenshotCard item={item} onPress={onPress} /> : <ScreenshotListItem item={item} onPress={onPress} />;
}

export function EmptyState({icon = 'photo-library', title, body, actionLabel, onAction}: {icon?: IconName; title: string; body: string; actionLabel?: string; onAction?: () => void}) {
  const {colors} = useAppTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, {backgroundColor: colors.primaryContainer}]}><AppIcon name={icon} size={30} color={colors.primary} /></View>
      <ThemedText accessibilityRole="header" style={typography.sectionTitle}>{title}</ThemedText>
      <ThemedText tone="secondary" style={[typography.body, styles.emptyBody]}>{body}</ThemedText>
      {actionLabel && onAction ? <SecondaryButton label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

export function InlineBanner({message, tone = 'info', actionLabel, onAction}: {message: string; tone?: 'info' | 'warning' | 'error' | 'success'; actionLabel?: string; onAction?: () => void}) {
  const {colors} = useAppTheme();
  const color = tone === 'error' ? colors.danger : tone === 'warning' ? colors.warning : tone === 'success' ? colors.success : colors.primary;
  const background = tone === 'error' ? colors.dangerContainer : tone === 'warning' ? colors.warningContainer : tone === 'success' ? colors.successContainer : colors.primaryContainer;
  return (
    <View accessibilityRole="alert" style={[styles.banner, {backgroundColor: background}]}>
      <AppIcon name={tone === 'error' ? 'error-outline' : tone === 'warning' ? 'warning-amber' : tone === 'success' ? 'check-circle-outline' : 'info-outline'} color={color} />
      <Text style={[styles.bannerText, {color}]}>{message}</Text>
      {actionLabel && onAction ? <Pressable accessibilityRole="button" onPress={onAction} style={styles.bannerAction}><Text style={[styles.bannerActionText, {color}]}>{actionLabel}</Text></Pressable> : null}
    </View>
  );
}

export function LoadingOverlay({label}: {label: string}) {
  const {colors} = useAppTheme();
  return <View accessibilityRole="progressbar" accessibilityLabel={label} style={[styles.loadingOverlay, {backgroundColor: colors.surfaceElevated, borderColor: colors.border}]}><ActivityIndicator color={colors.primary} /><ThemedText style={typography.body}>{label}</ThemedText></View>;
}

export function BottomActionSheet({visible, title, onClose, children}: PropsWithChildren<{visible: boolean; title: string; onClose: () => void}>) {
  const {colors} = useAppTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View accessible={false} style={styles.sheetBackdrop}>
        <Pressable accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={onClose} style={[StyleSheet.absoluteFillObject, {backgroundColor: colors.overlay}]} />
        <View accessible={false} accessibilityViewIsModal importantForAccessibility="yes" style={[styles.sheet, {backgroundColor: colors.surfaceElevated}]}>
          <View style={[styles.sheetHandle, {backgroundColor: colors.border}]} />
          <View style={styles.sheetHeader}><ThemedText accessibilityRole="header" style={typography.sectionTitle}>{title}</ThemedText><IconButton icon="close" label="Close" onPress={onClose} /></View>
          <ScrollView contentContainerStyle={styles.sheetContent}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {flex: 1}, fill: {flex: 1}, screenContent: {paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.md},
  header: {flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm}, headerCopy: {flex: 1, gap: spacing.xs},
  sectionHeader: {minHeight: componentHeights.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, textAction: {minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'flex-end'}, textActionLabel: {fontWeight: '800', fontSize: 14},
  button: {minHeight: componentHeights.button, borderRadius: radii.md, paddingHorizontal: spacing.md, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs}, buttonLabel: {fontSize: 16, fontWeight: '800'}, secondaryButtonLabel: {fontSize: 15, fontWeight: '800'},
  iconButton: {width: 48, height: 48, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center'}, iconBadge: {position: 'absolute', top: 3, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center'}, iconBadgeText: {fontSize: 10, fontWeight: '800', color: '#FFFFFF'},
  search: {minHeight: componentHeights.input, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, searchInput: {flex: 1, fontSize: 16, minHeight: 48}, searchPlaceholder: {fontSize: 16},
  statusSummary: {width: '48%', minHeight: 86, borderWidth: 1, borderRadius: radii.lg, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, statusIcon: {width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center'}, statusCount: {fontSize: 21, lineHeight: 25, fontWeight: '800'}, statusLabel: {fontSize: 12, lineHeight: 16, fontWeight: '700'}, privacyRow: {borderRadius: radii.md, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, privacyTitle: {fontSize: 13, lineHeight: 18, fontWeight: '700'},
  chip: {minHeight: 48, maxWidth: 220, borderWidth: 1, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginRight: spacing.xs}, chipLabel: {fontSize: 13, fontWeight: '700', flexShrink: 1}, chipCount: {fontSize: 11, fontWeight: '800'}, collectionDot: {width: 8, height: 8, borderRadius: 4},
  badge: {minHeight: 28, borderRadius: radii.pill, paddingHorizontal: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start'}, badgeLabel: {fontWeight: '800', fontSize: 11, textTransform: 'capitalize'}, reasonBadge: {height: 28, borderRadius: radii.pill, paddingHorizontal: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', maxWidth: '100%'}, reasonLabel: {fontWeight: '800', fontSize: 11, flexShrink: 1},
  thumbnail: {overflow: 'hidden'}, thumbnailFallback: {alignItems: 'center', justifyContent: 'center', gap: spacing.xs, overflow: 'hidden'},
  compactCard: {width: '48%', borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden', marginBottom: spacing.md}, compactImage: {width: '100%', aspectRatio: 0.86}, compactBody: {padding: spacing.sm, gap: spacing.xs}, metadataRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap'},
  listCard: {minHeight: 116, borderWidth: 1, borderRadius: radii.lg, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, listImage: {width: 88, height: 92, borderRadius: radii.sm}, listBody: {flex: 1, gap: spacing.xs},
  needsCard: {width: 250, borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden', marginRight: spacing.sm}, needsImage: {width: '100%', height: 176}, needsBody: {padding: spacing.sm, gap: spacing.xs}, inlineAction: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start'}, inlineActionLabel: {fontSize: 14, fontWeight: '800'},
  reviewCard: {borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden'}, reviewMain: {padding: spacing.sm, minHeight: 164, flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start'}, reviewImage: {width: 112, height: 144, borderRadius: radii.sm}, reviewCopy: {flex: 1, gap: spacing.xs}, confidence: {fontSize: 11, fontWeight: '700'}, suggestionPill: {minHeight: 48, maxWidth: 210, borderRadius: radii.pill, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 6}, suggestionPillText: {fontSize: 13, fontWeight: '800', flexShrink: 1}, smallTextAction: {minHeight: 48, alignSelf: 'flex-start', justifyContent: 'center'}, smallTextActionLabel: {fontSize: 12, fontWeight: '800'}, reviewActions: {minHeight: 58, borderTopWidth: 1, padding: 5, paddingLeft: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: 2}, reviewIconAction: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'}, acceptAction: {height: 48, borderRadius: radii.sm, paddingHorizontal: spacing.sm, marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4}, acceptLabel: {fontSize: 12, fontWeight: '800'},
  empty: {alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, gap: spacing.xs}, emptyIcon: {width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs}, emptyBody: {textAlign: 'center', maxWidth: 320},
  banner: {borderRadius: radii.md, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, bannerText: {flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600'}, bannerAction: {minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center'}, bannerActionText: {fontSize: 13, fontWeight: '800'},
  loadingOverlay: {borderWidth: 1, borderRadius: radii.md, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  sheetBackdrop: {flex: 1, justifyContent: 'flex-end'}, sheet: {maxHeight: '82%', borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, paddingTop: spacing.xs}, sheetHandle: {width: 40, height: 4, borderRadius: 2, alignSelf: 'center'}, sheetHeader: {paddingLeft: spacing.md, paddingRight: spacing.xs, minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, sheetContent: {paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm},
  pressed: {opacity: 0.7}, cardPressed: {opacity: 0.8, transform: [{scale: 0.995}]}, disabled: {opacity: 0.45},
  videoOverlay: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center'},
  storyContainer: {alignItems: 'center', width: 72, marginHorizontal: 6, gap: 4},
  storyRing: {width: 68, height: 68, borderRadius: 34, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  storyInner: {width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center'},
  storyLabel: {fontSize: 11, fontWeight: '400', textAlign: 'center'},
  feedPost: {marginBottom: 16},
  feedHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10},
  feedUser: {flexDirection: 'row', alignItems: 'center', gap: 8},
  feedAvatar: {width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center'},
  feedImage: {width: '100%', height: '100%'},
  feedActions: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 12},
  feedActionGroup: {flexDirection: 'row', alignItems: 'center', gap: 16},
  feedActionBtn: {padding: 2},
  feedBody: {paddingHorizontal: 12, paddingBottom: 12},
});

export const StoryCircle = memo(function StoryCircle({collection, onPress}: {collection: Collection; onPress: () => void}) {
  const {colors} = useAppTheme();
  return (
    <Pressable style={styles.storyContainer} onPress={onPress}>
      <View style={[styles.storyRing, {borderColor: colors.primary}]}>
        <View style={[styles.storyInner, {backgroundColor: colors.surfaceMuted}]}>
          <AppIcon name={(collection.icon || 'folder') as any} color={colors.primary} size={28} />
        </View>
      </View>
      <ThemedText style={styles.storyLabel} numberOfLines={1}>{collection.name}</ThemedText>
    </Pressable>
  );
});

export const FeedPost = memo(function FeedPost({item, onPress, onFavorite, onComment, onShare}: {item: ScreenshotItem; onPress: () => void; onFavorite: () => void; onComment: () => void; onShare: () => void}) {
  const {colors} = useAppTheme();
  
  // Calculate aspect ratio. Default to standard portrait if missing.
  const aspectRatio = 0.8;

  return (
    <View style={[styles.feedPost, {backgroundColor: colors.background}]}>
      {/* Post Header */}
      <View style={styles.feedHeader}>
        <View style={styles.feedUser}>
          <View style={[styles.feedAvatar, {backgroundColor: colors.surfaceMuted}]}>
            <AppIcon name={item.source === 'instagram' ? 'camera-alt' : item.source === 'browser' ? 'public' : 'smartphone'} size={16} />
          </View>
          <ThemedText style={typography.label}>{item.source ? item.source.charAt(0).toUpperCase() + item.source.slice(1) : 'Upload'}</ThemedText>
        </View>
        <AppIcon name="more-vert" size={20} />
      </View>

      {/* Post Image */}
      <Pressable onPress={onPress} style={{width: '100%', aspectRatio}}>
        <ScreenshotThumbnail item={item} style={styles.feedImage} />
      </Pressable>

      {/* Action Bar */}
      <View style={styles.feedActions}>
        <View style={styles.feedActionGroup}>
          <Pressable onPress={onFavorite} style={styles.feedActionBtn}>
            <AppIcon name={item.isFavorite ? "favorite" : "favorite-border"} color={item.isFavorite ? colors.danger : colors.textPrimary} size={28} />
          </Pressable>
          <Pressable onPress={onComment} style={styles.feedActionBtn}>
            <AppIcon name="chat-bubble-outline" color={colors.textPrimary} size={26} />
          </Pressable>
          <Pressable onPress={onShare} style={styles.feedActionBtn}>
            <AppIcon name="send" color={colors.textPrimary} size={26} />
          </Pressable>
        </View>
        <Pressable onPress={onPress} style={styles.feedActionBtn}>
          <AppIcon name="bookmark-border" color={colors.textPrimary} size={28} />
        </Pressable>
      </View>

      {/* Post Body */}
      <View style={styles.feedBody}>
        {item.title ? (
          <ThemedText style={typography.body}>
            <ThemedText style={typography.label}>{item.source ? item.source.charAt(0).toUpperCase() + item.source.slice(1) : 'Upload'} </ThemedText>
            {item.title}
          </ThemedText>
        ) : null}
        {item.tags && item.tags.length > 0 ? (
          <ThemedText tone="primary" style={[typography.body, {color: colors.primary, marginTop: 4}]}>
            {item.tags.map(t => `#${t}`).join(' ')}
          </ThemedText>
        ) : null}
        <ThemedText tone="muted" style={[typography.supporting, {marginTop: 6}]}>
          {new Intl.DateTimeFormat('en', {month: 'long', day: 'numeric'}).format(new Date(item.createdAt))}
        </ThemedText>
      </View>
    </View>
  );
});


