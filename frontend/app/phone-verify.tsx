import React, { useEffect, useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView,
  Platform, ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, setToken } from "@/src/api";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { translateApiError } from "@/src/errors";
import { colors, spacing, radius } from "@/src/theme";

export default function PhoneVerifyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, loading, refresh } = useAuth();
  const { phone, name, devOtp, resendAfter } = useLocalSearchParams<{
    phone: string; name?: string; devOtp?: string; resendAfter?: string;
  }>();

  // The backend decides the cooldown; fall back to 60s (one minute).
  const cooldown = Number(resendAfter) > 0 ? Number(resendAfter) : 60;

  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(cooldown);
  const [dev, setDev] = useState(devOtp ? String(devOtp) : "");

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  if (!loading && user) return <Redirect href="/(tabs)" />;

  const verify = async () => {
    setErr("");
    if (code.length !== 6) { setErr(t("enter_6_digit")); return; }
    setBusy(true);
    try {
      const res = await api.verifyPhoneOtp(String(phone), code, name ? String(name) : undefined);
      if (res?.access_token) await setToken(res.access_token);
      await refresh();
      // First-time users go straight to profile setup, not the dashboard.
      const done = res?.user?.profile_completed === true;
      router.replace(done ? "/(tabs)" : "/complete-profile");
    } catch (e: any) {
      setErr(translateApiError(e, t));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setErr("");
    try {
      const res = await api.sendPhoneOtp(String(phone));
      setDev(res?.dev_otp || "");
      setSeconds(res?.resend_after && res.resend_after > 0 ? res.resend_after : cooldown);
      setCode("");
      setErr("");
    } catch (e: any) {
      // If the server says we were too early, adopt its remaining seconds.
      const m = String(e?.message || "").match(/wait (\d+)s/i);
      if (m) setSeconds(Number(m[1]));
      setErr(translateApiError(e, t));
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: colors.surface }}
    >
      <View style={[styles.c, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl }]}>
        <Pressable testID="verify-phone-back" onPress={() => router.back()}>
          <Text style={{ color: colors.brandPrimary, fontSize: 16 }}>← {t("back")}</Text>
        </Pressable>

        <Text style={styles.logo}>📱</Text>
        <Text style={styles.title}>{t("phone_verify_title")}</Text>
        <Text style={styles.sub}>{t("phone_verify_sub")}</Text>
        <Text style={styles.phoneTag}>+91 {phone}</Text>

        <Text style={styles.label}>{t("code_label")}</Text>
        <TextInput
          testID="phone-otp-input"
          style={styles.input}
          keyboardType="number-pad"
          maxLength={6}
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          placeholderTextColor={colors.muted}
        />

        {dev ? <Text testID="phone-dev-otp" style={styles.dev}>Dev OTP: {dev}</Text> : null}
        {err ? <Text testID="phone-otp-error" style={styles.err}>{err}</Text> : null}

        <Pressable testID="phone-verify-btn" style={styles.btn} onPress={verify} disabled={busy}>
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("verify_btn")}</Text>}
        </Pressable>

        <Pressable
          testID="phone-resend-btn"
          onPress={resend}
          disabled={seconds > 0}
          style={[styles.link, seconds > 0 && styles.linkDisabled]}
        >
          <MaterialDesignIcons
            name={seconds > 0 ? "clock-outline" : "refresh"}
            size={16}
            color={seconds > 0 ? colors.muted : colors.brandPrimary}
          />
          <Text style={[styles.linkText, seconds > 0 && { color: colors.muted }]}>
            {seconds > 0
              ? `${t("resend_code_btn")} · ${seconds}s`
              : t("resend_code_btn")}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { paddingHorizontal: spacing.xl, flex: 1 },
  logo: { fontSize: 56, textAlign: "center", marginTop: spacing.lg },
  title: { fontSize: 24, fontWeight: "800", color: colors.onSurface, textAlign: "center", marginTop: spacing.sm },
  sub: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.xs },
  phoneTag: { fontSize: 15, color: colors.brandPrimary, fontWeight: "800", textAlign: "center", marginTop: spacing.xs },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.xl },
  input: {
    backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: 16, fontSize: 26,
    // No letterSpacing: with centred text Android draws the caret at the wrong
    // offset (it appeared at the end of the box). tabular-nums keeps the digits
    // evenly spaced instead.
    textAlign: "center", color: colors.onSurface, fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.xl },
  btnText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  dev: { color: colors.info, marginTop: spacing.md, textAlign: "center", fontWeight: "600" },
  link: { marginTop: spacing.lg, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: spacing.sm },
  linkDisabled: { opacity: 0.6 },
  linkText: { color: colors.brandPrimary, fontWeight: "700", fontSize: 14 },
});
