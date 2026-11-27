import { Feather } from "@expo/vector-icons";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts } from "../theme";

export type TileRect = { x: number; y: number; width: number; height: number };

export type TileLaunch = {
  /** Posição do tile tocado, em coordenadas da janela (`measureInWindow`). */
  rect: TileRect;
  color: string;
  icon: keyof typeof Feather.glyphMap;
  label: string;
  /** Raio do tile de origem. */
  radius?: number;
  /** Chamado quando o tile está parado no centro; a tela de destino abre por baixo do overlay. */
  navigate: () => void;
};

type Context = { launch: (input: TileLaunch) => void };

const TileTransitionContext = createContext<Context>({ launch: (input) => input.navigate() });

export const useTileTransition = () => useContext(TileTransitionContext);

const SQUARE = 64;
const BANNER_HEIGHT = 56;
const LABEL_CHAR_WIDTH = 9.2;

/**
 * Transição dos atalhos: o resto da tela some, o tile vira um quadrado com o ícone no centro,
 * sobe e se abre no banner colorido do topo, e então revela a tela de destino.
 */
export function TileTransitionProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState<TileLaunch | null>(null);
  const running = useRef(false);
  // 0 → 1: tile vai ao centro · 1 → 2: tile sobe e abre em banner.
  const progress = useRef(new Animated.Value(0)).current;
  const cover = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  const launch = useCallback(
    (input: TileLaunch) => {
      if (running.current) return;
      running.current = true;
      progress.setValue(0);
      cover.setValue(0);
      fade.setValue(1);
      setRun(input);

      Animated.parallel([
        Animated.timing(cover, { duration: 200, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: false }),
        Animated.timing(progress, { duration: 320, easing: Easing.out(Easing.cubic), toValue: 1, useNativeDriver: false }),
      ]).start(() => {
        input.navigate();
        Animated.sequence([
          Animated.delay(160),
          Animated.timing(progress, { duration: 440, easing: Easing.inOut(Easing.cubic), toValue: 2, useNativeDriver: false }),
          Animated.delay(140),
          Animated.timing(fade, { duration: 260, easing: Easing.out(Easing.quad), toValue: 0, useNativeDriver: false }),
        ]).start(() => {
          running.current = false;
          setRun(null);
        });
      });
    },
    [cover, fade, progress],
  );

  const value = useMemo(() => ({ launch }), [launch]);

  return (
    <TileTransitionContext.Provider value={value}>
      {children}
      {run ? <Overlay cover={cover} fade={fade} progress={progress} run={run} /> : null}
    </TileTransitionContext.Provider>
  );
}

function Overlay({
  run,
  progress,
  cover,
  fade,
}: {
  run: TileLaunch;
  progress: Animated.Value;
  cover: Animated.Value;
  fade: Animated.Value;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const { rect } = run;
  const centerX = (width - SQUARE) / 2;
  const centerY = height / 2 - SQUARE / 2 - 24;
  const bannerX = 20;
  const bannerY = insets.top + 14;
  const bannerWidth = width - 40;
  const labelWidth = run.label.length * LABEL_CHAR_WIDTH + 10;

  const input = [0, 1, 2];
  const tileStyle = {
    backgroundColor: run.color,
    borderRadius: progress.interpolate({ inputRange: input, outputRange: [run.radius ?? 18, 20, 18] }),
    height: progress.interpolate({ inputRange: input, outputRange: [rect.height, SQUARE, BANNER_HEIGHT] }),
    left: progress.interpolate({ inputRange: input, outputRange: [rect.x, centerX, bannerX] }),
    top: progress.interpolate({ inputRange: input, outputRange: [rect.y, centerY, bannerY] }),
    width: progress.interpolate({ inputRange: input, outputRange: [rect.width, SQUARE, bannerWidth] }),
  };
  const labelStyle = {
    opacity: progress.interpolate({ inputRange: [1.45, 1.9], outputRange: [0, 1], extrapolate: "clamp" }),
    width: progress.interpolate({ inputRange: [1.2, 1.9], outputRange: [0, labelWidth], extrapolate: "clamp" }),
  };

  return (
    <Animated.View pointerEvents="auto" style={[styles.overlay, { opacity: fade }]}>
      <Animated.View style={[styles.cover, { opacity: cover }]} />
      <Animated.View style={[styles.tile, tileStyle]}>
        <Feather color={colors.white} name={run.icon} size={22} />
        <Animated.Text numberOfLines={1} style={[styles.label, labelStyle]}>
          {run.label}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 999 },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  tile: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    overflow: "hidden",
    position: "absolute",
  },
  label: { color: colors.white, fontFamily: fonts.extraBold, fontSize: 17, letterSpacing: -0.3, paddingLeft: 10 },
});

export type Measurable = {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};

/** Mede um tile na janela (usado pelos atalhos antes de disparar a transição). */
export function measureTile(view: Measurable | null): Promise<TileRect | null> {
  return new Promise((resolve) => {
    if (!view) return resolve(null);
    view.measureInWindow((x, y, tileWidth, tileHeight) => {
      resolve(tileWidth > 0 && tileHeight > 0 ? { x, y, width: tileWidth, height: tileHeight } : null);
    });
  });
}
