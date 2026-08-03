import {useColorScheme} from 'react-native';
import {themeFor} from '@/constants/theme';
import {useAppStore} from '@/stores/useAppStore';

export function useAppTheme() {
  const appearance = useAppStore(state => state.settings.appearance);
  const system = useColorScheme();
  return themeFor(appearance, system);
}
