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
  const onAnimationFinishRef = useRef(onAnimationFinish);
  const onFadeOutCompleteRef = useRef(onFadeOutComplete);
  const fadeStartedRef = useRef(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    onAnimationFinishRef.current = onAnimationFinish;
    onFadeOutCompleteRef.current = onFadeOutComplete;
  });

  // Hide the native splash immediately on mount
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const markFinished = () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setIsAnimationComplete(true);
      onAnimationFinishRef.current();
    };
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (!active) return;
      setReduceMotion(enabled);
      if (enabled) markFinished();
    });
    // Cap how long the splash can wait if Lottie stalls or drops onAnimationFinish
    const safetyTimer = setTimeout(() => {
      if (active) markFinished();
    }, 700);
    return () => {
      active = false;
      clearTimeout(safetyTimer);
    };
  }, []);

  // When BOTH the app is ready and the animation is complete, fade out once
  useEffect(() => {
    if (!isAppReady || !isAnimationComplete || fadeStartedRef.current) return;
    fadeStartedRef.current = true;
    let cancelled = false;
    let deferTimer: ReturnType<typeof setTimeout> | undefined;

    const animation = Animated.timing(opacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    });
    animation.start(() => {
      if (cancelled) return;
      deferTimer = setTimeout(() => {
        if (!cancelled) onFadeOutCompleteRef.current();
      }, 0);
    });

    return () => {
      cancelled = true;
      if (deferTimer !== undefined) clearTimeout(deferTimer);
      animation.stop();
    };
  }, [isAppReady, isAnimationComplete, opacity]);

  const handleAnimationFinish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setIsAnimationComplete(true);
    onAnimationFinishRef.current();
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
        speed={3}
        autoPlay={!reduceMotion}
        onAnimationFinish={handleAnimationFinish}
        style={{width: '100%', height: '100%'}}
        resizeMode="contain"
      />
    </Animated.View>
  );
}
