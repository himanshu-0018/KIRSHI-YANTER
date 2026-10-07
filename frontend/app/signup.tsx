import React, { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useRouter, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { api } from "@/src/api";
import { colors, spacing, radius } from "@/src/theme";

export default function SignupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, loading } = useAuth();
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [loadingSubmit, setLoading] = useState(false);

  if (!loading && user) return <Redirect href="/(tabs)" />;

  const submit = async () => {
    setErr("");
    if (!name || !mobile || !email) { setErr(t("fill_all_fields")); return; }
    setLoading(true);
    try {
      const resp: any = await api.signup({ name: name.trim(), mobile: mobile.trim(), email: email.trim() });
      router.replace({ pathname: "/verify", params: { email: email.trim(), devOtp: resp.dev_otp || "" } });
    } catch (e: any) { setErr(String(e.message)); }
    finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView contentContainerStyle={[styles.c, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl }]} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} testID="back-btn" style={{ marginBottom: spacing.md }}>
          <Text style={{ color: colors.brandPrimary, fontSize: 16 }}>← {t("back")}</Text>
        </Pressable>
        <Text style={styles.heading}>{t("create_account")}</Text>
        <Text style={styles.sub}>{t("tagline")}</Text>

        <Text style={styles.label}>{t("name")}</Text>
        <TextInput testID="signup-name-input" style={styles.input} value={name} onChangeText={setName} placeholder="Ramesh Kumar" placeholderTextColor={colors.muted} />
        <Text style={styles.label}>{t("mobile")}</Text>
        <TextInput testID="signup-mobile-input" style={styles.input} keyboardType="phone-pad" value={mobile} onChangeText={setMobile} placeholder="+91 98765 43210" placeholderTextColor={colors.muted} />
        <Text style={styles.label}>{t("email")}</Text>
        <TextInput testID="signup-email-input" style={styles.input} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.muted} />
        <Text style={styles.otpHint}>{t("signup_otp_hint")}</Text>
        {err ? <Text testID="signup-error" style={styles.err}>{err}</Text> : null}
        <Pressable testID="signup-submit-btn" style={styles.btn} onPress={submit} disabled={loadingSubmit}>
          {loadingSubmit ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("create_account")}</Text>}
        </Pressable>
        <Pressable testID="goto-login-btn" onPress={() => router.replace("/login")} style={{ marginTop: spacing.lg, alignItems: "center" }}>
          <Text style={styles.link}>{t("already_have_account")} <Text style={{ color: colors.brandPrimary, fontWeight: "700" }}>{t("login")}</Text></Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  heading: { fontSize: 28, fontWeight: "800", color: colors.onSurface, marginTop: spacing.md },
  sub: { fontSize: 14, color: colors.muted, marginTop: spacing.xs },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.md },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 14, fontSize: 16, color: colors.onSurface },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.xl },
  btnText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  link: { color: colors.onSurfaceTertiary, fontSize: 14 },
  otpHint: { color: colors.muted, fontSize: 13, marginTop: spacing.sm, lineHeight: 18 },
});
