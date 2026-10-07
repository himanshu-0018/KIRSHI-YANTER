import React, { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useRouter, useLocalSearchParams, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { api } from "@/src/api";
import { colors, spacing, radius } from "@/src/theme";

export default function VerifyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { refresh, user, loading } = useAuth();
  const { email, devOtp } = useLocalSearchParams<{ email: string; devOtp?: string }>();
  const [otp, setOtp] = useState("");
  const [err, setErr] = useState("");
  const [loadingSubmit, setLoading] = useState(false);
  const [info, setInfo] = useState(devOtp ? `Dev OTP: ${devOtp}` : "");

  if (!loading && user) return <Redirect href="/(tabs)" />;

  const submit = async () => {
    setErr("");
    if (otp.length !== 6) { setErr(t("enter_6_digit")); return; }
    setLoading(true);
    try {
      await api.verifyEmail(String(email), otp);
      await refresh();
      router.replace("/(tabs)");
    } catch (e: any) { setErr(String(e.message)); }
    finally { setLoading(false); }
  };

  const resend = async () => {
    setErr(""); setInfo("");
    try {
      const resp: any = await api.resendOtp(String(email));
      setInfo(resp.dev_otp ? `Dev OTP: ${resp.dev_otp}` : t("code_sent_email"));
    } catch (e: any) { setErr(String(e.message)); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.c, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}>
        <Pressable onPress={() => router.back()} testID="back-btn">
          <Text style={{ color: colors.brandPrimary, fontSize: 16 }}>← {t("back")}</Text>
        </Pressable>
        <Text style={styles.logo}>📧</Text>
        <Text style={styles.title}>{t("verify_email")}</Text>
        <Text style={styles.sub}>{t("verify_desc")}</Text>
        <Text style={styles.emailTag}>{email}</Text>

        <Text style={styles.label}>{t("enter_otp")}</Text>
        <TextInput testID="otp-input" style={styles.input} keyboardType="number-pad" maxLength={6} value={otp} onChangeText={setOtp} placeholder="000000" placeholderTextColor={colors.muted} />
        {info ? <Text testID="otp-info" style={styles.info}>{info}</Text> : null}
        {err ? <Text testID="otp-error" style={styles.err}>{err}</Text> : null}
        <Pressable testID="verify-submit-btn" style={styles.btn} onPress={submit} disabled={loadingSubmit}>
          {loadingSubmit ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("verify")}</Text>}
        </Pressable>
        <Pressable testID="resend-otp-btn" onPress={resend} style={{ marginTop: spacing.lg, alignItems: "center" }}>
          <Text style={{ color: colors.brandPrimary, fontWeight: "700" }}>{t("resend_code")}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { paddingHorizontal: spacing.xl, flex: 1 },
  logo: { fontSize: 56, textAlign: "center", marginTop: spacing.lg },
  title: { fontSize: 26, fontWeight: "800", color: colors.onSurface, textAlign: "center", marginTop: spacing.sm },
  sub: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.xs },
  emailTag: { fontSize: 14, color: colors.brandPrimary, fontWeight: "700", textAlign: "center", marginTop: spacing.xs },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.xl },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 16, fontSize: 24, letterSpacing: 8, textAlign: "center", color: colors.onSurface, fontWeight: "700" },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.xl },
  btnText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  info: { color: colors.info, marginTop: spacing.md, textAlign: "center", fontWeight: "600" },
});
