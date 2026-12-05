import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

export const WALKTHROUGH_KEY = "ky_walkthrough_seen";

/** Three quick slides shown once, right after the user completes their profile.
 *  Placed here on purpose: before login it adds friction, but after the profile
 *  step the user is committed and the tips land with context. */
export default function WalkthroughScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { width } = useWindowDimensions();
  const [i, setI] = useState(0);

  const slides = [
    { icon: "storefront-outline", title: t("walk_1_title"), body: t("walk_1_body"), tint: colors.brandPrimary },
    { icon: "shield-check-outline", title: t("walk_2_title"), body: t("walk_2_body"), tint: colors.brandSecondary },
    { icon: "plus-circle-outline", title: t("walk_3_title"), body: t("walk_3_body"), tint: colors.brandPrimary },
  ];
  const last = i === slides.length - 1;
  const s = slides[i];

  const finish = async () => {
    try {
      await AsyncStorage.setItem(WALKTHROUGH_KEY, "1");
    } catch {
      // non-critical: worst case the tour shows once more
    }
    router.replace("/(tabs)");
  };

  return (
    <View style={[styles.c, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.lg }]}>
      <View style={styles.topRow}>
        <Text style={styles.step}>{t("walk_step")} {i + 1}/{slides.length}</Text>
        <Pressable testID="walk-skip" onPress={finish} hitSlop={10}>
          <Text style={styles.skip}>{t("walk_skip")}</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        <View style={[styles.iconWrap, { backgroundColor: colors.brandTertiary, width: Math.min(160, width * 0.4), height: Math.min(160, width * 0.4), borderRadius: Math.min(80, width * 0.2) }]}>
          <MaterialDesignIcons name={s.icon as any} size={Math.min(84, width * 0.21)} color={s.tint} />
        </View>
        <Text style={styles.title}>{s.title}</Text>
        <Text style={styles.desc}>{s.body}</Text>
      </View>

      <View style={styles.dots}>
        {slides.map((_, idx) => (
          <View key={idx} style={[styles.dot, idx === i && styles.dotActive]} />
        ))}
      </View>

      <View style={styles.footer}>
        <Pressable
          testID="walk-next"
          style={styles.btn}
          onPress={() => (last ? finish() : setI((v) => v + 1))}
        >
          <Text style={styles.btnText}>{last ? t("walk_start") : t("walk_next")}</Text>
          <MaterialDesignIcons name={last ? "check" : "arrow-right"} size={18} color={colors.onBrandPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: spacing.xl },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  step: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  skip: { fontSize: 14, color: colors.brandPrimary, fontWeight: "700" },
  body: { flex: 1, alignItems: "center", justifyContent: "center" },
  iconWrap: { alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  title: { fontSize: 24, fontWeight: "800", color: colors.onSurface, textAlign: "center", marginBottom: spacing.md },
  desc: { fontSize: 15, color: colors.muted, textAlign: "center", lineHeight: 22, maxWidth: 320 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: spacing.lg },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotActive: { width: 22, backgroundColor: colors.brandPrimary },
  footer: {},
  btn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: colors.brandPrimary, paddingVertical: 15, borderRadius: radius.lg,
  },
  btnText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
});
