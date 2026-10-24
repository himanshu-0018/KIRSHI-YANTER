import React, { useEffect } from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/src/auth-context";
import { colors } from "@/src/theme";

export default function Index() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    (async () => {
      const seenLang = await AsyncStorage.getItem("ky_lang_seen");
      if (!seenLang) {
        router.replace("/language");
        return;
      }
      if (user) {
        if (user.profile_completed === false) { router.replace("/complete-profile"); return; }
        router.replace("/(tabs)");
        return;
      }
      else router.replace("/phone-login");
    })();
  }, [loading, user, router]);

  return (
    <View style={styles.c} testID="splash">
      <Text style={styles.logo}>🌾</Text>
      <Text style={styles.title}>Krishi Yanter</Text>
      <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 16 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  logo: { fontSize: 72 },
  title: { fontSize: 28, fontWeight: "800", color: colors.brandPrimary, marginTop: 12 },
});
