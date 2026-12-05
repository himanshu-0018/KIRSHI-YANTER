import React from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, Image } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl, API_URL } from "@/src/api";
import { Linking, Share } from "react-native";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { useConfirm } from "@/src/confirm";
import { useToast } from "@/src/toast";
import { translateApiError } from "@/src/errors";
import { colors, spacing, radius } from "@/src/theme";

const PLAY_PACKAGE = "com.himanshu.krishiyanter";
const PLAY_WEB = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;
const PLAY_MARKET = `market://details?id=${PLAY_PACKAGE}`;

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useLang();
  const toast = useToast();
  const { confirm } = useConfirm();

  const pendingQ = useQuery({
    queryKey: ["requests-pending-count"],
    queryFn: api.incomingPendingCount,
    enabled: !!user,
    refetchInterval: 15000,
  });
  const pending = pendingQ.data?.count ?? 0;

  const onDeleteAccount = async () => {
    const ok = await confirm({
      title: t("delete_account"),
      message: t("delete_account_warning"),
      confirmLabel: t("delete_account"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteAccount();
      toast.show(t("account_deleted_goodbye"), "success");
      await logout();
      router.replace("/phone-login");
    } catch (e: any) {
      toast.show(translateApiError(e, t), "error");
    }
  };

  const onLogout = async () => {
    await logout();
    router.replace("/phone-login");
  };

  if (!user) {
    return (
      <View style={[styles.c, { paddingTop: insets.top + spacing.xl, alignItems: "center" }]}>
        <Text style={styles.hint}>{t("login_to_profile")}</Text>
        <Pressable testID="profile-goto-login" style={styles.btn} onPress={() => router.push("/phone-login")}>
          <Text style={styles.btnText}>{t("login")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.surface }} contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + 100, paddingHorizontal: spacing.lg }}>
      <Text style={styles.title}>{t("account")}</Text>

      <View style={styles.card}>
        {user.avatar ? (
          <Image source={{ uri: fileUrl(user.avatar) }} style={styles.avatarImg} />
        ) : (
          <View style={styles.avatar}>
            <Text style={{ fontSize: 32, color: colors.onBrandPrimary, fontWeight: "800" }}>
              {(user.name || "?").charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
        <Text style={styles.name}>{user.name || `${user.first_name || ""} ${user.last_name || ""}`.trim()}</Text>
        {!!user.email && !user.email.endsWith("@phone.krishiyanter.app") && (
          <Text style={styles.email}>{user.email}</Text>
        )}
        <Text style={styles.mobile}>{user.mobile}</Text>
        {user.role === "admin" && <View style={styles.badge}><Text style={styles.badgeText}>ADMIN</Text></View>}
      </View>

      <Pressable testID="goto-edit-profile" style={styles.row} onPress={() => router.push("/complete-profile")}>
        <MaterialDesignIcons name="account-edit" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("edit_profile")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      <Pressable testID="goto-my-ads" style={styles.row} onPress={() => router.push("/my-ads")}>
        <MaterialDesignIcons name="format-list-bulleted" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("my_listings")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      <Pressable testID="goto-requests" style={styles.row} onPress={() => router.push("/requests")}>
        <MaterialDesignIcons name="handshake" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("contact_requests")}</Text>
        {pending > 0 && (
          <View style={styles.unreadBadge} testID="requests-pending-badge">
            <Text style={styles.unreadBadgeText}>{pending}</Text>
          </View>
        )}
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      <Pressable testID="goto-notifications" style={styles.row} onPress={() => router.push("/notifications")}>
        <MaterialDesignIcons name="bell-outline" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("notifications")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      {user.role === "admin" && (
        <Pressable testID="goto-admin" style={styles.row} onPress={() => router.push("/admin")}>
          <MaterialDesignIcons name="shield-crown" size={22} color={colors.brandSecondary} />
          <Text style={styles.rowText}>{t("admin_dashboard")}</Text>
          <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
        </Pressable>
      )}

      <Text style={styles.sec}>{t("settings")}</Text>
      <Pressable
        testID="rate-app"
        style={styles.row}
        onPress={async () => {
          try {
            await Linking.openURL(PLAY_MARKET);
          } catch {
            Linking.openURL(PLAY_WEB);
          }
        }}
      >
        <MaterialDesignIcons name="star-outline" size={22} color={colors.brandSecondary} />
        <Text style={styles.rowText}>{t("rate_app")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      <Pressable
        testID="share-app"
        style={styles.row}
        onPress={async () => {
          try {
            await Share.share({
              message: `${t("share_message")}${PLAY_WEB}`,
            });
          } catch {}
        }}
      >
        <MaterialDesignIcons name="share-variant-outline" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("share_app")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      <Text style={styles.sec}>{t("legal")}</Text>
      <Pressable testID="goto-privacy" style={styles.row} onPress={() => Linking.openURL(`${API_URL.replace(/\/api$/, "")}/privacy`)}>
        <MaterialDesignIcons name="shield-lock-outline" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("privacy_policy")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>
      <Pressable testID="goto-terms" style={styles.row} onPress={() => Linking.openURL(`${API_URL.replace(/\/api$/, "")}/terms`)}>
        <MaterialDesignIcons name="file-document-outline" size={22} color={colors.brandPrimary} />
        <Text style={styles.rowText}>{t("terms_of_use")}</Text>
        <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
      </Pressable>

      <Text style={styles.sec}>{t("change_language")}</Text>
      <View style={styles.langRow}>
        <Pressable testID="lang-en" onPress={() => setLang("en")} style={[styles.langBtn, lang === "en" && styles.langBtnActive]}>
          <Text style={[styles.langText, lang === "en" && styles.langTextActive]}>English</Text>
        </Pressable>
        <Pressable testID="lang-hi" onPress={() => setLang("hi")} style={[styles.langBtn, lang === "hi" && styles.langBtnActive]}>
          <Text style={[styles.langText, lang === "hi" && styles.langTextActive]}>हिंदी</Text>
        </Pressable>
      </View>

      <Pressable testID="delete-account-btn" onPress={onDeleteAccount} style={[styles.logoutBtn, styles.deleteBtn]}>
        <MaterialDesignIcons name="account-remove-outline" size={20} color={colors.error} />
        <Text style={styles.logoutText}>{t("delete_account")}</Text>
      </Pressable>

      <Pressable testID="logout-btn" onPress={onLogout} style={styles.logoutBtn}>
        <MaterialDesignIcons name="logout" size={20} color={colors.error} />
        <Text style={styles.logoutText}>{t("logout")}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  title: { fontSize: 24, fontWeight: "800", color: colors.onSurface, marginBottom: spacing.lg },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.xl, alignItems: "center" },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  avatarImg: { width: 76, height: 76, borderRadius: 38, marginBottom: spacing.md, backgroundColor: colors.surfaceTertiary },
  name: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  email: { fontSize: 14, color: colors.muted, marginTop: 4 },
  mobile: { fontSize: 14, color: colors.muted, marginTop: 2 },
  badge: { marginTop: spacing.sm, backgroundColor: colors.brandSecondary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.sm },
  badgeText: { color: colors.onBrandSecondary, fontSize: 11, fontWeight: "800" },
  unreadBadge: { backgroundColor: colors.error, borderRadius: radius.pill, minWidth: 22, height: 22, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unreadBadgeText: { color: colors.onError, fontSize: 11, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md },
  rowText: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.onSurface },
  sec: { fontSize: 14, fontWeight: "700", color: colors.onSurfaceTertiary, marginTop: spacing.xl, marginBottom: spacing.sm },
  langRow: { flexDirection: "row", gap: spacing.sm },
  langBtn: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingVertical: 14, borderRadius: radius.md, alignItems: "center" },
  langBtnActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  langText: { fontSize: 15, fontWeight: "600", color: colors.onSurface },
  langTextActive: { color: colors.onBrandPrimary },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: spacing.xl, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.error, paddingVertical: 14, borderRadius: radius.md },
  deleteBtn: { marginTop: spacing.sm, borderColor: colors.error },
  logoutText: { color: colors.error, fontWeight: "700", fontSize: 15 },
  hint: { fontSize: 15, color: colors.muted, marginBottom: spacing.md },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 14, paddingHorizontal: 32, borderRadius: radius.lg },
  btnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
