import React, { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useRouter, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { api } from "@/src/api";
import { colors, spacing, radius } from "@/src/theme";

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [loadingSubmit, setLoading] = useState(false);

  // Already signed in — never show the login form again (back-stack guard).
  if (!loading && user) return <Redirect href="/(tabs)" />;

  const submit = async () => {
    setErr("");
    if (!email.trim()) { setErr(t("enter_email")); return; }
    setLoading(true);
    try {
      const resp: any = await api.login(email.trim());
      router.push({ pathname: "/verify", params: { email: email.trim(), devOtp: resp.dev_otp || "" } });
    } catch (e: any) {
      setErr(String(e.message || ""));
    } finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView contentContainerStyle={[styles.c, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.logo}>🌾</Text>
        <Text style={styles.title}>{t("app_name")}</Text>
        <Text style={styles.sub}>{t("tagline")}</Text>
        <View style={{ height: spacing.xl }} />
        <Text style={styles.heading}>{t("login")}</Text>
        <Text style={styles.label}>{t("email")}</Text>
        <TextInput testID="login-email-input" style={styles.input} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.muted} />
        <Text style={styles.otpHint}>{t("login_otp_hint")}</Text>
        {err ? <Text testID="login-error" style={styles.err}>{err}</Text> : null}
        <Pressable testID="login-submit-btn" style={styles.btn} onPress={submit} disabled={loadingSubmit}>
          {loadingSubmit ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("send_code") || "Send Code"}</Text>}
        </Pressable>
        <Pressable testID="goto-signup-btn" onPress={() => router.push("/signup")} style={{ marginTop: spacing.lg, alignItems: "center" }}>
          <Text style={styles.link}>{t("new_here")} <Text style={{ color: colors.brandPrimary, fontWeight: "700" }}>{t("signup")}</Text></Text>
        </Pressable>
        <Pressable testID="goto-phone-login" onPress={() => router.replace("/phone-login")} style={{ marginTop: spacing.md, alignItems: "center", paddingVertical: spacing.sm }}>
          <Text style={{ color: colors.brandPrimary, fontWeight: "700", fontSize: 14 }}>{t("use_phone_instead")}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  logo: { fontSize: 56, textAlign: "center" },
  title: { fontSize: 30, fontWeight: "800", color: colors.brandPrimary, textAlign: "center", marginTop: spacing.sm },
  sub: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.xs },
  heading: { fontSize: 22, fontWeight: "800", color: colors.onSurface, marginBottom: spacing.lg },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.md },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 14, fontSize: 16, color: colors.onSurface },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.xl },
  btnText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  link: { color: colors.onSurfaceTertiary, fontSize: 14 },
  otpHint: { color: colors.muted, fontSize: 13, marginTop: spacing.sm, lineHeight: 18 },
});
