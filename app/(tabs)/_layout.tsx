import {Tabs} from 'expo-router';
import {MaterialIcons} from '@expo/vector-icons';
import {useAppStore} from '@/stores/useAppStore';
import {useAppTheme} from '@/hooks/useAppTheme';
import {componentHeights, typography} from '@/constants/theme';

const icons = {
  index: 'home',
  inbox: 'inbox',
  library: 'photo-library',
  reminders: 'notifications-none',
  settings: 'settings',
} as const;

export default function TabLayout() {
  const {colors} = useAppTheme();
  const inboxCount = useAppStore(state => state.screenshots.filter(item => item.status === 'inbox').length);
  return (
    <Tabs screenOptions={({route}) => ({
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.textMuted,
      tabBarStyle: {backgroundColor: colors.surfaceElevated, borderTopColor: colors.border, minHeight: componentHeights.tabBar, paddingTop: 6},
      tabBarLabelStyle: {...typography.label, fontSize: 11, marginBottom: 4},
      tabBarIcon: ({color, size}) => <MaterialIcons name={icons[route.name as keyof typeof icons]} color={color} size={Math.min(size, 24)} />,
      tabBarHideOnKeyboard: true,
    })}>
      <Tabs.Screen name="index" options={{title: 'Home'}} />
      <Tabs.Screen name="inbox" options={{title: 'Inbox', tabBarBadge: inboxCount || undefined, tabBarBadgeStyle: {backgroundColor: colors.danger, color: colors.textOnAccent, fontSize: 10}}} />
      <Tabs.Screen name="library" options={{title: 'Library'}} />
      <Tabs.Screen name="reminders" options={{title: 'Reminders'}} />
      <Tabs.Screen name="settings" options={{title: 'Settings'}} />
    </Tabs>
  );
}
