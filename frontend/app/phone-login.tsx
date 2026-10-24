import React, { useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from "react-native";
import { useRouter, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api } from "@/src/api";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { translateApiError } from "@/src/errors";
import { isValidIndianMobile } from "@/src/phone-auth";
import { colors, spacing, radius } from "@/src/theme";

export default function PhoneLoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, loading } = useAuth();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);

  if (!loading && user) return <Redirect href="/(tabs)" />;

  const send = async () => {
    setErr("");
    const digits = phone.replace(/\D/g, "");
    if (!isValidIndianMobile(digits)) {
      setErr(t("phone_invalid"));
      return;
    }
    setSending(true);
    try {
      const res = await api.sendPhoneOtp(digits);
      router.push({
        pathname: "/phone-verify",
        params: {
          phone: digits,
          name: name.trim(),
          devOtp: res?.dev_otp || "",
          resendAfter: String(res?.resend_after ?? 60),
        },
      });
    } catch (e: any) {
      setErr(translateApiError(e, t));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: colors.surface }}
    >
      <ScrollView
        contentContainerStyle={[
          styles.c,
          { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable testID="phone-back" onPress={() => router.back()} style={{ marginBottom: spacing.md }}>
          <Text style={{ color: colors.brandPrimary, fontSize: 16 }}>← {t("back")}</Text>
        </Pressable>

        <Text style={styles.logo}>🌾</Text>
        <Text style={styles.title}>{t("phone_login_title")}</Text>
        <Text style={styles.sub}>{t("phone_login_sub")}</Text>

        <Text style={styles.label}>{t("phone_number_label")}</Text>
        <View style={styles.phoneRow}>
          <View style={styles.prefix}>
            <Text style={styles.prefixText}>+91</Text>
          </View>
          <TextInput
            testID="phone-input"
            style={styles.phoneInput}
            keyboardType="number-pad"
            maxLength={10}
            value={phone}
            onChangeText={(v) => setPhone(v.replace(/\D/g, "").slice(0, 10))}
            placeholder={t("phone_placeholder")}
            placeholderTextColor={colors.muted}
          />
        </View>
        <Text style={styles.hint}>{t("phone_hint")}</Text>

        <Text style={styles.label}>{t("your_name_label")}</Text>
        <TextInput
          testID="phone-name-input"
          style={styles.input}
          value={name}
          onChangeText={setName}
          maxLength={100}
          placeholder={t("name")}
          placeholderTextColor={colors.muted}
        />

        {err ? <Text testID="phone-error" style={styles.err}>{err}</Text> : null}

        <Pressable testID="phone-send-btn" style={styles.btn} onPress={send} disabled={sending}>
          {sending ? (
            <ActivityIndicator color={colors.onBrandPrimary} />
          ) : (
            <>
              <MaterialDesignIcons name="message-text" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.btnText}>{t("send_code_btn")}</Text>
            </>
          )}
        </Pressable>

        <Pressable
          testID="phone-use-email"
          onPress={() => router.replace("/login")}
          style={styles.link}
        >
          <Text style={styles.linkText}>{t("use_email_instead")}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  logo: { fontSize: 48, textAlign: "center" },
  title: { fontSize: 24, fontWeight: "800", color: colors.onSurface, textAlign: "center", marginTop: spacing.sm },
  sub: { fontSize: 13, color: colors.muted, textAlign: "center", marginTop: spacing.xs, marginBottom: spacing.lg },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.md },
  phoneRow: { flexDirection: "row", gap: spacing.sm },
  prefix: {
    backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, paddingHorizontal: 14, justifyContent: "center",
  },
  prefixText: { fontSize: 16, fontWeight: "800", color: colors.onSurface },
  phoneInput: {
    flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: 14, fontSize: 18, letterSpacing: 1, color: colors.onSurface,
  },
  input: {
    backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: 14, fontSize: 16, color: colors.onSurface,
  },
  btn: {
    flexDirection: "row", gap: 8, justifyContent: "center", alignItems: "center",
    backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.lg, marginTop: spacing.xl,
  },
  btnText: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  hint: { fontSize: 12, color: colors.muted, marginTop: 6, lineHeight: 16 },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  link: { marginTop: spacing.lg, alignItems: "center", paddingVertical: spacing.sm },
  linkText: { color: colors.brandPrimary, fontSize: 14, fontWeight: "700" },
});
