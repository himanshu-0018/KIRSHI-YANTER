import React from "react";
import { View, Text, Pressable, StyleSheet, ImageBackground } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang, Lang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

export default function LanguageScreen() {
  const router = useRouter();
  const { setLang } = useLang();
  const insets = useSafeAreaInsets();

  const choose = async (l: Lang) => {
    setLang(l);
    await AsyncStorage.setItem("ky_lang_seen", "1");
    router.replace("/phone-login");
  };

  return (
    <View style={styles.c}>
      <ImageBackground
        source={{ uri: "https://images.unsplash.com/photo-1606739211185-2c846d734a6d?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200" }}
        style={styles.bg}
      >
        <LinearGradient colors={["transparent", "rgba(26,36,33,0.95)"]} style={styles.scrim} />
        <View style={[styles.content, { paddingBottom: insets.bottom + spacing.xl, paddingTop: insets.top + spacing.xl }]}>
          <View style={{ flex: 1 }} />
          <Text style={styles.logo}>🌾</Text>
          <Text style={styles.appName}>Krishi Yanter</Text>
          <Text style={styles.tag}>Buy & Sell Agricultural Equipment</Text>
          <View style={{ height: spacing.xl }} />
          <Text style={styles.choose}>Choose your language / भाषा चुनें</Text>
          <Pressable testID="lang-en-btn" style={styles.btnPrimary} onPress={() => choose("en")}>
            <Text style={styles.btnPrimaryText}>English</Text>
          </Pressable>
          <Pressable testID="lang-hi-btn" style={styles.btnSecondary} onPress={() => choose("hi")}>
            <Text style={styles.btnSecondaryText}>हिंदी (Hindi)</Text>
          </Pressable>
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, backgroundColor: colors.surfaceInverse },
  bg: { flex: 1 },
  scrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  content: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: "flex-end" },
  logo: { fontSize: 56, textAlign: "center" },
  appName: { fontSize: 36, fontWeight: "800", color: "#FFF", textAlign: "center", marginTop: spacing.sm },
  tag: { fontSize: 15, color: "#F9F8F6", textAlign: "center", marginTop: spacing.xs, opacity: 0.9 },
  choose: { color: "#F9F8F6", fontSize: 14, textAlign: "center", marginBottom: spacing.md, opacity: 0.85 },
  btnPrimary: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, marginBottom: spacing.md, alignItems: "center" },
  btnPrimaryText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  btnSecondary: { backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", paddingVertical: 16, borderRadius: radius.lg, alignItems: "center" },
  btnSecondaryText: { color: "#FFF", fontSize: 17, fontWeight: "700" },
});
