import React, {useRef, useState, useEffect} from 'react';
import {Animated, StyleSheet, AccessibilityInfo} from 'react-native';
import LottieView from 'lottie-react-native';
import * as SplashScreen from 'expo-splash-screen';
import {useAppTheme} from '@/hooks/useAppTheme';

interface AnimatedSplashProps {
  onAnimationFinish: () => void;
  onFadeOutComplete: () => void;
  isAppReady: boolean;
}

export function AnimatedSplash({onAnimationFinish, onFadeOutComplete, isAppReady}: AnimatedSplashProps) {
  const theme = useAppTheme();
  const opacity = useRef(new Animated.Value(1)).current;
  const [isAnimationComplete, setIsAnimationComplete] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  // Hide the native splash immediately on mount
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      setReduceMotion(enabled);
      if (enabled) {
        setIsAnimationComplete(true);
        onAnimationFinish();
      }
    });
  }, [onAnimationFinish]);

  // When BOTH the app is ready and the animation is complete, fade out
  useEffect(() => {
    if (isAppReady && isAnimationComplete) {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        onFadeOutComplete();
      });
    }
  }, [isAppReady, isAnimationComplete, opacity, onFadeOutComplete]);

  const handleAnimationFinish = () => {
    setIsAnimationComplete(true);
    onAnimationFinish();
  };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.isDark ? '#000000' : '#ffffff',
          opacity,
          zIndex: 9999,
          alignItems: 'center',
          justifyContent: 'center',
        },
      ]}
      pointerEvents={isAppReady && isAnimationComplete ? 'none' : 'auto'}
    >
      <LottieView
        // Use extracted JSON (5KB vector) instead of the .lottie ZIP
        source={require('../assets/splash_anim.json')}
        loop={false}
        autoPlay={!reduceMotion}
        onAnimationFinish={handleAnimationFinish}
        style={{width: '100%', height: '100%'}}
        resizeMode="contain"
      />
    </Animated.View>
  );
}
