import React, { useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator, Image,
} from "react-native";
import { useRouter, Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { WALKTHROUGH_KEY } from "./walkthrough";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl } from "@/src/api";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { translateApiError } from "@/src/errors";
import { useToast } from "@/src/toast";
import { colors, spacing, radius } from "@/src/theme";

/** Shown once, right after the first successful SMS login. */
export default function CompleteProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, loading, refresh } = useAuth();
  const toast = useToast();

  const [firstName, setFirstName] = useState(user?.first_name || "");
  const [lastName, setLastName] = useState(user?.last_name || "");
  const [email, setEmail] = useState(
    user?.email && !user.email.endsWith("@phone.krishiyanter.app") ? user.email : "",
  );
  const [address, setAddress] = useState(user?.address || "");
  const [zip, setZip] = useState(user?.zip_code || "");
  const [avatar, setAvatar] = useState<string | null>(user?.avatar || null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  if (!loading && !user) return <Redirect href="/phone-login" />;

  // Same screen serves onboarding and later edits.
  const isEdit = user?.profile_completed === true;

  const pickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setErr(t("permission_gallery")); return; }
    // No allowsEditing: that opened the native crop screen whose only action is
    // labelled "Crop". Picking a photo now just completes with the system's
    // Done/Add button, and the avatar is displayed cropped to a circle.
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"] as any, quality: 0.6, exif: false,
    });
    if (r.canceled) return;
    setUploading(true); setErr("");
    try {
      const a = r.assets[0];
      const up = await api.uploadFile(a.uri, a.fileName || `avatar-${Date.now()}.jpg`, a.mimeType || "image/jpeg");
      setAvatar(up.path);
    } catch (e: any) {
      setErr(translateApiError(e, t));
    } finally { setUploading(false); }
  };

  const save = async () => {
    setErr("");
    if (!firstName.trim() || !lastName.trim()) { setErr(t("fill_name")); return; }
    if (!address.trim()) { setErr(t("fill_address")); return; }
    if (!zip.trim()) { setErr(t("fill_zip")); return; }
    setSaving(true);
    try {
      await api.updateProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim() || undefined,
        address: address.trim(),
        zip_code: zip.trim(),
        avatar: avatar || undefined,
      });
      await refresh();
      toast.show(t("profile_saved"), "success");
      if (isEdit) {
        router.back();
      } else {
        // First-time users get a three-slide tour, then land on the feed.
        let seen: string | null = null;
        try {
          seen = await AsyncStorage.getItem(WALKTHROUGH_KEY);
        } catch {}
        router.replace(seen ? "/(tabs)" : "/walkthrough");
      }
    } catch (e: any) {
      setErr(translateApiError(e, t));
    } finally { setSaving(false); }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: colors.surface }}
    >
      <ScrollView
        contentContainerStyle={[styles.c, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        {isEdit && (
          <Pressable testID="profile-edit-back" onPress={() => router.back()} style={{ marginBottom: spacing.md }}>
            <Text style={{ color: colors.brandPrimary, fontSize: 16 }}>← {t("back")}</Text>
          </Pressable>
        )}
        <Text style={styles.title}>{isEdit ? t("edit_profile") : t("complete_profile_title")}</Text>
        <Text style={styles.sub}>{t("complete_profile_sub")}</Text>

        {/* avatar */}
        <View style={styles.avatarRow}>
          <Pressable testID="profile-avatar" onPress={pickAvatar} style={styles.avatarWrap} disabled={uploading}>
            {uploading ? (
              <ActivityIndicator color={colors.brandPrimary} />
            ) : avatar ? (
              <Image source={{ uri: fileUrl(avatar) }} style={styles.avatarImg} />
            ) : (
              <MaterialDesignIcons name="camera-plus" size={26} color={colors.brandPrimary} />
            )}
          </Pressable>
          <Text style={styles.avatarHint}>{t("profile_photo_hint")}</Text>
        </View>

        <Text style={styles.label}>{t("first_name_label")} *</Text>
        <TextInput testID="profile-first-name" style={styles.input} value={firstName} onChangeText={setFirstName} maxLength={50} placeholderTextColor={colors.muted} />

        <Text style={styles.label}>{t("last_name_label")} *</Text>
        <TextInput testID="profile-last-name" style={styles.input} value={lastName} onChangeText={setLastName} maxLength={50} placeholderTextColor={colors.muted} />

        <Text style={styles.label}>{t("email_optional")}</Text>
        <TextInput
          testID="profile-email"
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>{t("address_label")} *</Text>
        <TextInput
          testID="profile-address"
          style={[styles.input, styles.textarea]}
          value={address}
          onChangeText={setAddress}
          multiline
          maxLength={300}
          textAlignVertical="top"
          placeholder={t("address_placeholder")}
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>{t("zip_label")} *</Text>
        <TextInput
          testID="profile-zip"
          style={styles.input}
          value={zip}
          onChangeText={(v) => setZip(v.replace(/[^\d]/g, "").slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="452001"
          placeholderTextColor={colors.muted}
        />

        {err ? <Text testID="profile-error" style={styles.err}>{err}</Text> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Pressable testID="profile-save-btn" style={styles.btn} onPress={save} disabled={saving}>
          {saving ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{isEdit ? t("save_changes") : t("save_and_continue")}</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  title: { fontSize: 26, fontWeight: "800", color: colors.onSurface },
  sub: { fontSize: 13, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.lg, lineHeight: 18 },
  avatarRow: { alignItems: "center", marginBottom: spacing.lg },
  avatarWrap: {
    width: 96, height: 96, borderRadius: 48, backgroundColor: colors.brandTertiary,
    borderWidth: 2, borderColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarHint: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.md },
  input: {
    backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: 13, fontSize: 15, color: colors.onSurface,
  },
  textarea: { height: 84, paddingTop: 12 },
  err: { color: colors.error, marginTop: spacing.md, textAlign: "center" },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.divider },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 15, borderRadius: radius.lg, alignItems: "center" },
  btnText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
});
