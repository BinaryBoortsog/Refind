import {StyleSheet} from 'react-native';
import {Tabs} from 'expo-router';
import {MaterialIcons} from '@expo/vector-icons';
import {useAppStore} from '@/stores/useAppStore';
import {useAppTheme} from '@/hooks/useAppTheme';
import {componentHeights} from '@/constants/theme';

const icons = {
  index: 'photo-library',
  inbox: 'inbox',
  reminders: 'notifications-none',
  settings: 'settings',
} as const;

export default function TabLayout() {
  const {colors} = useAppTheme();
  const inboxCount = useAppStore(state => {
    let count = 0;
    for (const item of state.screenshots) {
      if (item.status === 'inbox') count += 1;
    }
    return count;
  });
  const pendingReminders = useAppStore(state => {
    let count = 0;
    for (const r of state.reminders) {
      if (!r.completed) count += 1;
    }
    return count;
  });

  return (
    <Tabs screenOptions={({route}) => ({
      headerShown: false,
      lazy: true,
      freezeOnBlur: true,
      animation: 'none',
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.textMuted,
      tabBarStyle: {backgroundColor: colors.background, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, minHeight: componentHeights.tabBar, paddingTop: 6, elevation: 0, shadowOpacity: 0},
      tabBarLabelStyle: {fontSize: 11, fontWeight: '700', marginBottom: 4},
      tabBarIcon: ({color}) => (
        <MaterialIcons
          name={(icons[route.name as keyof typeof icons] || 'help') as any}
          color={color}
          size={24}
        />
      ),
      tabBarHideOnKeyboard: true,
    })}>
      <Tabs.Screen name="index" options={{title: 'Library'}} />
      <Tabs.Screen name="inbox" options={{title: 'Inbox', tabBarBadge: inboxCount || undefined, tabBarBadgeStyle: {backgroundColor: colors.danger, color: colors.textOnAccent, fontSize: 10}}} />
      <Tabs.Screen name="reminders" options={{title: 'Reminders', tabBarBadge: pendingReminders || undefined, tabBarBadgeStyle: {backgroundColor: colors.primary, color: colors.textOnAccent, fontSize: 10}}} />
      <Tabs.Screen name="settings" options={{title: 'Settings'}} />
    </Tabs>
  );
}
