// Krishi Yanter design tokens. Light theme only.
import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

const light = {
  surface: "#F9F8F6",
  onSurface: "#1A2421",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#1A2421",
  surfaceTertiary: "#EBE8E0",
  onSurfaceTertiary: "#3E4D45",
  surfaceInverse: "#1F2E25",
  onSurfaceInverse: "#FFFFFF",
  muted: "#5C6B61",

  brand: "#2A6F41",
  onBrand: "#FFFFFF",
  brandPrimary: "#2A6F41",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#D48D1D",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#D8E6DC",
  onBrandTertiary: "#194A2B",

  success: "#287D3C",
  onSuccess: "#FFFFFF",
  warning: "#D48D1D",
  onWarning: "#FFFFFF",
  error: "#B93826",
  onError: "#FFFFFF",
  info: "#3B6B59",
  onInfo: "#FFFFFF",

  border: "#E3DFD5",
  borderStrong: "#C4BEAF",
  divider: "#E8E4DA",
};

export type ThemeColors = typeof light;
export const defaultScheme = "light" satisfies ColorScheme;
export const themes: { light: ThemeColors; dark?: ThemeColors } = { light };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 6, md: 12, lg: 20, pill: 999 };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}
setColorScheme?.(themes.dark ? null : defaultScheme);

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme =
    system === "light" || system === "dark" ? system : defaultScheme;
  return { scheme, colors: themes[scheme] ?? themes.light };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}

export const colors = light;
