import React, { useEffect, useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView,
  Platform, ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getAuth, getIdToken, signInWithPhoneNumber } from "@react-native-firebase/auth";
import { api, setToken } from "@/src/api";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import {
  getPhoneConfirmation, setPhoneConfirmation, toE164, firebaseAuthErrorMessage,
} from "@/src/phone-auth";
import { colors, spacing, radius } from "@/src/theme";

export default function PhoneVerifyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, loading, refresh } = useAuth();
  const { phone, name } = useLocalSearchParams<{ phone: string; name?: string }>();

  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(30);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  if (!loading && user) return <Redirect href="/(tabs)" />;

  /** Exchange the Firebase session for our own JWT. */
  const finish = async () => {
    const fbUser = getAuth().currentUser;
    if (!fbUser) throw new Error("no-firebase-user");
    const idToken = await getIdToken(fbUser);
    const res = await api.authFirebase(idToken, name ? String(name) : undefined);
    if (res?.access_token) await setToken(res.access_token);
    await refresh();
    router.replace("/(tabs)");
  };

  const verify = async () => {
    setErr("");
    if (code.length !== 6) { setErr(t("enter_6_digit")); return; }
    setBusy(true);
    try {
      const confirmation = getPhoneConfirmation();
      if (!confirmation) { setErr(t("err_code_expired")); return; }
      try {
        await confirmation.confirm(code);
      } catch (e: any) {
        // Android may auto-verify and already have a signed-in user.
        if (!getAuth().currentUser) throw e;
      }
      await finish();
    } catch (e: any) {
      setErr(e?.code ? firebaseAuthErrorMessage(e, t) : (e?.message || t("err_code_invalid")));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setErr("");
    try {
      const confirmation = await signInWithPhoneNumber(getAuth(), toE164(String(phone)));
      setPhoneConfirmation(confirmation);
      setSeconds(30);
    } catch (e: any) {
      setErr(firebaseAuthErrorMessage(e, t));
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

        {err ? <Text testID="phone-otp-error" style={styles.err}>{err}</Text> : null}

        <Pressable testID="phone-verify-btn" style={styles.btn} onPress={verify} disabled={busy}>
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("verify_btn")}</Text>}
        </Pressable>

        <Pressable
          testID="phone-resend-btn"
          onPress={resend}
          disabled={seconds > 0}
          style={styles.link}
        >
          <Text style={[styles.linkText, seconds > 0 && { color: colors.muted }]}>
            {seconds > 0 ? `${t("resend_code_btn")} (${seconds})` : t("resend_code_btn")}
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
    borderRadius: radius.md, padding: 16, fontSize: 24, letterSpacing: 8,
    textAlign: "center", color: colors.onSurface, fontWeight: "700",
  },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.xl },
  btnText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  link: { marginTop: spacing.lg, alignItems: "center", paddingVertical: spacing.sm },
  linkText: { color: colors.brandPrimary, fontWeight: "700", fontSize: 14 },
});
