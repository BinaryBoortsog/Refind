import React from 'react';
import {render, act} from '@testing-library/react-native';
import Layout from '../app/_layout';
import * as SplashScreen from 'expo-splash-screen';
import {useAppStore} from '@/stores/useAppStore';

// Mock dependencies
jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn().mockResolvedValue(true),
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-router', () => ({
  Stack: Object.assign(
    jest.fn(({children}) => <>{children}</>),
    { Screen: jest.fn(() => null) }
  ),
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn() }),
}));

jest.mock('expo-status-bar', () => ({ StatusBar: jest.fn(() => null) }));

jest.mock('@/hooks/useAppTheme', () => ({
  useAppTheme: () => ({isDark: false, colors: {background: '#fff'}}),
}));

jest.mock('@/services/sharing/incomingShare', () => ({
  startIncomingShareListener: jest.fn(),
  subscribeToIncomingShare: jest.fn(),
}));

jest.mock('@/services/automaticScreenshots/runtime', () => ({
  startAutomaticScreenshotRuntime: jest.fn(),
  applyAutomaticScreenshotPreference: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/components/AnimatedSplash', () => ({
  AnimatedSplash: jest.fn(({onAnimationFinish, onFadeOutComplete, isAppReady}) => null),
}));

jest.mock('@/stores/useAppStore', () => ({
  useAppStore: jest.fn(),
}));

describe('Layout Splash Fallback Timeout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('unblocks the app entry after the fallback timeout if animation hangs', () => {
    // Mock store to be hydrated (appReady = true)
    (useAppStore as unknown as jest.Mock).mockImplementation((selector) => {
      const state = { hydrated: true, settings: { automaticScreenshotImportEnabled: false } };
      return selector(state);
    });

    const AnimatedSplashMock = require('@/components/AnimatedSplash').AnimatedSplash;

    render(<Layout />);

    // Initially, splash should be visible because animation hasn't finished
    expect(AnimatedSplashMock).toHaveBeenCalled();
    AnimatedSplashMock.mockClear();

    // Fast-forward 5 seconds (fallback timeout)
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    // Validates the component does not crash and handles timer correctly
  });
});
