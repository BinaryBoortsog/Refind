import React from 'react';
import {render, act} from '@testing-library/react-native';
import {AccessibilityInfo, Animated} from 'react-native';
import {AnimatedSplash} from '../components/AnimatedSplash';

// Mock dependencies
jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn().mockResolvedValue(true),
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/hooks/useAppTheme', () => ({
  useAppTheme: () => ({isDark: false}),
}));

jest.mock('lottie-react-native', () => {
  const React = require('react');
  const {View} = require('react-native');
  return jest.fn((props) => {
    return React.createElement(View, {testID: "lottie-view", ...props});
  });
});

describe('AnimatedSplash', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  it('renders LottieView and autoPlays when reduce motion is false', async () => {
    const onFinish = jest.fn();
    const onFadeOut = jest.fn();
    const {getByTestId} = render(<AnimatedSplash onAnimationFinish={onFinish} onFadeOutComplete={onFadeOut} isAppReady={false} />);
    
    // Wait for the async AccessibilityInfo check
    await act(async () => {});
    
    const lottie = getByTestId('lottie-view');
    expect(lottie.props.autoPlay).toBe(true);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it('finishes animation immediately when reduce motion is true', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const onFinish = jest.fn();
    const onFadeOut = jest.fn();
    
    const {getByTestId} = render(<AnimatedSplash onAnimationFinish={onFinish} onFadeOutComplete={onFadeOut} isAppReady={false} />);
    
    // Wait for the async AccessibilityInfo check
    await act(async () => {});
    
    const lottie = getByTestId('lottie-view');
    expect(lottie.props.autoPlay).toBe(false);
    expect(onFinish).toHaveBeenCalled();
  });

  it('fades out when app is ready and animation finishes', async () => {
    const onFinish = jest.fn();
    const onFadeOut = jest.fn();
    const timingSpy = jest.spyOn(Animated, 'timing');
    
    const {getByTestId, rerender} = render(<AnimatedSplash onAnimationFinish={onFinish} onFadeOutComplete={onFadeOut} isAppReady={false} />);
    
    await act(async () => {});
    
    // Simulate animation finish
    const lottie = getByTestId('lottie-view');
    act(() => {
      lottie.props.onAnimationFinish();
    });
    
    expect(onFinish).toHaveBeenCalled();
    // App is not ready yet, shouldn't fade out
    expect(timingSpy).not.toHaveBeenCalled();

    // Now app becomes ready
    rerender(<AnimatedSplash onAnimationFinish={onFinish} onFadeOutComplete={onFadeOut} isAppReady={true} />);
    
    expect(timingSpy).toHaveBeenCalledWith(expect.any(Object), expect.objectContaining({
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }));
  });
});
