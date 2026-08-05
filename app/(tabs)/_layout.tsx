import {Tabs} from 'expo-router';
import {MaterialIcons} from '@expo/vector-icons';
import {useAppStore} from '@/stores/useAppStore';
import {useAppTheme} from '@/hooks/useAppTheme';
import {componentHeights, typography} from '@/constants/theme';

const icons = {
  index: 'search',
  add: 'add-box',
  inbox: 'favorite-border',
  settings: 'person-outline',
} as const;

export default function TabLayout() {
  const {colors} = useAppTheme();
  const inboxCount = useAppStore(state => state.screenshots.filter(item => item.status === 'inbox').length);
  return (
    <Tabs screenOptions={({route}) => ({
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.textMuted,
      tabBarStyle: {backgroundColor: colors.background, borderTopColor: colors.border, minHeight: componentHeights.tabBar, paddingTop: 6, elevation: 0, shadowOpacity: 0},
      tabBarLabelStyle: {display: 'none'},
      tabBarIcon: ({color, size, focused}) => <MaterialIcons name={focused ? (icons[route.name as keyof typeof icons] || 'help').replace('-outline', '').replace('-border', '') as any : icons[route.name as keyof typeof icons] || 'help'} color={color} size={28} />,
      tabBarHideOnKeyboard: true,
    })}>
      <Tabs.Screen name="index" options={{title: 'Library'}} />
      <Tabs.Screen name="add" options={{title: 'Import'}} />
      <Tabs.Screen name="inbox" options={{title: 'Activity', tabBarBadge: inboxCount || undefined, tabBarBadgeStyle: {backgroundColor: colors.danger, color: colors.textOnAccent, fontSize: 10}}} />
      <Tabs.Screen name="settings" options={{title: 'Profile'}} />
      <Tabs.Screen name="reminders" options={{href: null}} />
    </Tabs>
  );
}
