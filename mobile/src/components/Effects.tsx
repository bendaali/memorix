import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

const CONFETTI_COLORS = [
  '#10B981',
  '#A78BFA',
  '#F59E0B',
  '#38BDF8',
  '#F472B6',
  '#4ADE80',
  '#FACC15',
];

interface ParticleConfig {
  id: number;
  dx: number;
  dy: number;
  rot: number;
  color: string;
  w: number;
  h: number;
  round: boolean;
  delay: number;
}

export function ConfettiBurst({
  active,
  count = 26,
}: {
  active: boolean;
  count?: number;
}) {
  const particles = useMemo<ParticleConfig[]>(() => {
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + ((i % 3) - 1) * 0.2;
      const spread = 85 + ((i * 37) % 120);
      return {
        id: i,
        dx: Math.cos(angle) * spread,
        dy: Math.sin(angle) * spread * 0.7 - 55,
        rot: ((i % 2 === 0 ? 1 : -1) * (160 + (i * 23) % 200)),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        w: 7 + (i % 4) * 2,
        h: i % 3 === 0 ? 7 + (i % 4) * 2 : 11 + (i % 3) * 2,
        round: i % 3 === 0,
        delay: (i % 6) * 25,
      };
    });
  }, [count]);

  const anims = useRef(particles.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!active) return;
    anims.forEach((a) => a.setValue(0));
    const seq = anims.map((val, i) =>
      Animated.timing(val, {
        toValue: 1,
        duration: 1150,
        delay: particles[i].delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      })
    );
    Animated.parallel(seq).start();
  }, [active, anims, particles]);

  if (!active) return null;

  return (
    <View pointerEvents="none" style={styles.confettiLayer}>
      {particles.map((p, idx) => {
        const progress = anims[idx];
        const translateX = progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, p.dx],
        });
        const translateY = progress.interpolate({
          inputRange: [0, 0.35, 1],
          outputRange: [0, p.dy, p.dy + 130],
        });
        const rotate = progress.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', `${p.rot}deg`],
        });
        const opacity = progress.interpolate({
          inputRange: [0, 0.12, 0.75, 1],
          outputRange: [0, 1, 1, 0],
        });
        const scale = progress.interpolate({
          inputRange: [0, 0.2, 1],
          outputRange: [0.3, 1.1, 0.7],
        });

        return (
          <Animated.View
            key={p.id}
            style={[
              styles.particle,
              {
                width: p.w,
                height: p.h,
                borderRadius: p.round ? 999 : 3,
                backgroundColor: p.color,
                opacity,
                transform: [{ translateX }, { translateY }, { rotate }, { scale }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

export function AnimatedPage({
  pageKey,
  direction = 1,
  children,
}: {
  pageKey: string;
  direction?: 1 | -1;
  children: React.ReactNode;
}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    opacity.setValue(0);
    translateX.setValue(direction * 22);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(translateX, {
        toValue: 0,
        stiffness: 340,
        damping: 28,
        mass: 0.7,
        useNativeDriver: true,
      }),
    ]).start();
  }, [pageKey, direction, opacity, translateX]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateX }] }}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  confettiLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 30,
  },
  particle: {
    position: 'absolute',
  },
});
