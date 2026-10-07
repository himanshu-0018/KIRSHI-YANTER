import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, FlatList, ActivityIndicator, KeyboardAvoidingView, Platform, Image, Switch } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Picker } from "@react-native-picker/picker";
import * as ImagePicker from "expo-image-picker";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { useToast } from "@/src/toast";
import { useConfirm } from "@/src/confirm";
import { colors, spacing, radius } from "@/src/theme";
import { EXTRA_SCHEMA_TYPES } from "@/src/schemas";

type Tab = "categories" | "users" | "listings" | "deals" | "chats" | "settings";

export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLang();
  const [tab, setTab] = useState<Tab>("categories");

  if (!user || user.role !== "admin") {
    return (
      <View style={styles.block}>
        <Text style={styles.hint}>{t("access_denied")}</Text>
        <Pressable testID="admin-access-denied-back" onPress={() => router.back()}><Text style={{ color: colors.brandPrimary }}>← {t("back")}</Text></Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="admin-back-btn" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>{t("admin_dashboard")}</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.segmentWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.segRow}>
          {([
            { k: "categories", label: t("manage_categories"), icon: "shape" },
            { k: "users", label: t("manage_users"), icon: "account-group" },
            { k: "listings", label: t("all_listings"), icon: "format-list-bulleted" },
            { k: "deals", label: t("all_deals"), icon: "handshake" },
            { k: "chats", label: t("all_chats"), icon: "forum" },
            { k: "settings", label: t("settings"), icon: "cog" },
          ] as const).map((s) => (
            <Pressable
              key={s.k}
              testID={`seg-${s.k}`}
              onPress={() => setTab(s.k)}
              style={[styles.seg, tab === s.k && styles.segActive]}
            >
              <MaterialDesignIcons name={s.icon as any} size={16} color={tab === s.k ? colors.onBrandPrimary : colors.onSurface} />
              <Text style={[styles.segText, tab === s.k && styles.segTextActive]}>{s.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {tab === "categories" && <CategoriesTab />}
      {tab === "users" && <UsersTab />}
      {tab === "listings" && <AllListingsTab />}
      {tab === "deals" && <DealsTab />}
      {tab === "chats" && <ChatsTab />}
      {tab === "settings" && <SettingsTab />}
    </View>
  );
}

function CategoriesTab() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { t } = useLang();
  const toast = useToast();
  const { confirm } = useConfirm();
  const q = useQuery({ queryKey: ["categories"], queryFn: api.categories });
  const [form, setForm] = useState({ key: "", label_en: "", label_hi: "", emoji: "", image: "", icon: "cog", schema_type: "generic" });
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setErr(t("permission_gallery")); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] as any, quality: 0.7 });
    if (r.canceled) return;
    setUploading(true); setErr("");
    try {
      const a = r.assets[0];
      const up = await api.uploadFile(a.uri, a.fileName || `cat-${Date.now()}.jpg`, a.mimeType || "image/jpeg");
      setForm((f) => ({ ...f, image: up.path }));
    } catch (e: any) { setErr(String(e.message)); }
    finally { setUploading(false); }
  };

  const create = async () => {
    setErr("");
    if (!form.key.trim()) { setErr(t("enter_cat_key")); return; }
    if (!form.label_en.trim()) { setErr(t("enter_en_label")); return; }
    if (!form.label_hi.trim()) { setErr(t("enter_hi_label")); return; }
    setCreating(true);
    try {
      await api.adminCreateCategory({
        key: form.key.trim(),
        label_en: form.label_en.trim(),
        label_hi: form.label_hi.trim(),
        emoji: form.emoji.trim() || "🌾",
        image: form.image || undefined,
        icon: form.icon || "cog",
        schema_type: form.schema_type || "generic",
      });
      setForm({ key: "", label_en: "", label_hi: "", emoji: "", image: "", icon: "cog", schema_type: "generic" });
      qc.invalidateQueries({ queryKey: ["categories"] });
    } catch (e: any) { setErr(String(e.message)); }
    finally { setCreating(false); }
  };

  const del = async (key: string, label: string) => {
    const ok = await confirm({
      title: t("confirm_delete_category"),
      message: label,
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.adminDeleteCategory(key);
      qc.invalidateQueries({ queryKey: ["categories"] });
      toast.show(t("deleted_success"), "success");
    } catch (e: any) { toast.show(String(e.message), "error"); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 80 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.secTitle}>{t("add_new_category")}</Text>
        <View style={styles.formCard}>
          <Text style={styles.label}>{t("category_image")}</Text>
          <Pressable testID="cat-image-picker" style={styles.imagePicker} onPress={pickImage} disabled={uploading}>
            {uploading ? (
              <ActivityIndicator color={colors.brandPrimary} />
            ) : form.image ? (
              <View style={styles.imagePickedRow}>
                <Image source={{ uri: fileUrl(form.image) }} style={styles.imagePreview} />
                <Text style={styles.imagePickerText}>{t("change_image")}</Text>
              </View>
            ) : (
              <>
                <MaterialDesignIcons name="image-plus" size={26} color={colors.brandPrimary} />
                <Text style={styles.imagePickerText}>{t("pick_image")}</Text>
              </>
            )}
          </Pressable>
          <Text style={styles.label}>{t("key_unique")}</Text>
          <TextInput testID="cat-key" style={styles.input} autoCapitalize="none" value={form.key} onChangeText={(v) => setForm({ ...form, key: v.replace(/\s+/g, "_").toLowerCase() })} placeholder="e.g. harvester" placeholderTextColor={colors.muted} />
          <Text style={styles.label}>{t("label_en_field")}</Text>
          <TextInput testID="cat-label-en" style={styles.input} value={form.label_en} onChangeText={(v) => setForm({ ...form, label_en: v })} placeholderTextColor={colors.muted} />
          <Text style={styles.label}>{t("label_hi_field")}</Text>
          <TextInput testID="cat-label-hi" style={styles.input} value={form.label_hi} onChangeText={(v) => setForm({ ...form, label_hi: v })} placeholderTextColor={colors.muted} />
          <Text style={styles.label}>{t("schema_type")}</Text>
          <View style={styles.pickerWrap}>
            <Picker testID="cat-schema" selectedValue={form.schema_type} onValueChange={(v) => setForm({ ...form, schema_type: v })}>
              <Picker.Item label={t("schema_generic")} value="generic" />
              <Picker.Item label={t("schema_tractor")} value="tractor" />
              <Picker.Item label={t("schema_trolley")} value="trolley" />
              <Picker.Item label={t("schema_rotavator")} value="rotavator" />
              {EXTRA_SCHEMA_TYPES.map((s) => <Picker.Item key={s.value} label={s.label} value={s.value} />)}
            </Picker>
          </View>
          {err ? <Text style={styles.err}>{err}</Text> : null}
          <Pressable testID="create-category-btn" style={styles.btn} onPress={create} disabled={creating}>
            {creating ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("create_category")}</Text>}
          </Pressable>
        </View>

        <Text style={styles.secTitle}>{t("existing_categories")}</Text>
        {q.data?.map((c: any) => (
          <View key={c.key} style={styles.row} testID={`admin-cat-${c.key}`}>
            {c.image ? (
              <Image source={{ uri: fileUrl(c.image) }} style={styles.catThumb} />
            ) : (
              <Text style={{ fontSize: 24 }}>{c.emoji}</Text>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{c.label_en} <Text style={styles.rowSub}>({c.label_hi})</Text></Text>
              <Text style={styles.rowSub}>key: {c.key} · schema: {c.schema_type}</Text>
            </View>
            <Pressable testID={`del-cat-${c.key}`} onPress={() => del(c.key, c.label_en)} style={styles.iconBtn} hitSlop={8}>
              <MaterialDesignIcons name="trash-can-outline" size={20} color={colors.error} />
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function UsersTab() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { t } = useLang();
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["admin-users", search], queryFn: () => api.adminUsers(search || undefined) });

  const toggleBan = async (uid: string) => {
    try { await api.adminToggleBan(uid); qc.invalidateQueries({ queryKey: ["admin-users"] }); } catch {}
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <View style={styles.searchWrap}>
          <MaterialDesignIcons name="magnify" size={20} color={colors.muted} />
          <TextInput testID="user-search" style={styles.search} value={search} onChangeText={setSearch} placeholder={t("search_users")} placeholderTextColor={colors.muted} />
        </View>
      </View>
      <FlatList
        data={q.data || []}
        keyExtractor={(u) => u.user_id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 80, gap: spacing.sm }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : <Text style={styles.hint}>{t("no_users")}</Text>}
        renderItem={({ item }) => (
          <View style={styles.row} testID={`admin-user-${item.user_id}`}>
            <View style={styles.avatar}><Text style={{ color: "#FFF", fontWeight: "800" }}>{item.name?.[0]?.toUpperCase()}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>
                {item.name}
                {item.role === "admin" && <Text style={styles.adminTag}>  ADMIN</Text>}
                {item.is_banned && <Text style={styles.banTag}>  BANNED</Text>}
              </Text>
              <Text style={styles.rowSub}>{item.email}</Text>
              <Text style={styles.rowSub}>{item.mobile}</Text>
            </View>
            {item.role !== "admin" && (
              <Pressable
                testID={`ban-${item.user_id}`}
                onPress={() => toggleBan(item.user_id)}
                style={[styles.actionBtn, { backgroundColor: item.is_banned ? colors.success : colors.error }]}
              >
                <Text style={styles.actionText}>{item.is_banned ? t("unban") : t("ban")}</Text>
              </Pressable>
            )}
          </View>
        )}
      />
    </View>
  );
}

function AllListingsTab() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { t } = useLang();
  const toast = useToast();
  const { confirm } = useConfirm();
  const [status, setStatus] = useState<string>("active");
  const q = useQuery({ queryKey: ["admin-listings", status], queryFn: () => api.adminAllListings(status) });

  const del = async (id: string, title: string) => {
    const ok = await confirm({
      title: t("confirm_delete"),
      message: title,
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.adminDeleteListing(id);
      qc.invalidateQueries({ queryKey: ["admin-listings"] });
      toast.show(t("listing_deleted"), "success");
    } catch (e: any) { toast.show(String(e?.message || t("delete_failed")), "error"); }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.filterRow}>
        {["active", "deleted"].map((s) => (
          <Pressable key={s} testID={`filter-${s}`} onPress={() => setStatus(s)} style={[styles.filterChip, status === s && styles.filterChipActive]}>
            <Text style={[styles.filterText, status === s && styles.filterTextActive]}>{s.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={q.data || []}
        keyExtractor={(i) => i.listing_id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 80, gap: spacing.md }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : <Text style={styles.hint}>{t("no_listings_admin")}</Text>}
        renderItem={({ item }) => (
          <View style={styles.listingCard} testID={`admin-listing-${item.listing_id}`}>
            {item.photos?.[0] ? (
              <Image source={{ uri: fileUrl(item.photos[0]) }} style={styles.listingImg} />
            ) : (
              <View style={[styles.listingImg, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}><Text style={{ fontSize: 24 }}>🚜</Text></View>
            )}
            <View style={{ flex: 1, padding: spacing.sm }}>
              <Text style={styles.rowTitle} numberOfLines={1}>₹ {Number(item.price).toLocaleString("en-IN")}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>{t("by_seller")} {item.owner_name}</Text>
            </View>
            {item.status === "active" && (
              <Pressable testID={`admin-del-${item.listing_id}`} onPress={() => del(item.listing_id, item.title)} style={styles.iconBtn} hitSlop={8}>
                <MaterialDesignIcons name="trash-can-outline" size={20} color={colors.error} />
              </Pressable>
            )}
          </View>
        )}
      />
    </View>
  );
}

function DealsTab() {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const [status, setStatus] = useState<string>("");
  const q = useQuery({ queryKey: ["admin-deals", status], queryFn: () => api.adminContactRequests(status || undefined) });

  const statusColor = (s: string) =>
    s === "accepted" ? colors.success : s === "rejected" ? colors.error : colors.brandSecondary;

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.filterRow}>
        {["", "pending", "accepted", "rejected"].map((s) => (
          <Pressable key={s || "all"} testID={`deal-filter-${s || "all"}`} onPress={() => setStatus(s)} style={[styles.filterChip, status === s && styles.filterChipActive]}>
            <Text style={[styles.filterText, status === s && styles.filterTextActive]}>{(s || "all").toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        testID="admin-deals-list"
        data={q.data || []}
        keyExtractor={(i) => i.request_id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 80, gap: spacing.sm }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : <Text style={styles.hint}>{t("no_deals")}</Text>}
        renderItem={({ item }) => (
          <View style={styles.row} testID={`admin-deal-${item.request_id}`}>
            <View style={[styles.channelIcon, { backgroundColor: item.channel === "whatsapp" ? "#25D366" : colors.brandPrimary }]}>
              <MaterialDesignIcons name={item.channel === "whatsapp" ? "whatsapp" : "phone"} size={18} color="#FFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>{item.listing_title}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>{item.buyer_name} → {item.seller_name || t("seller_word")}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>{t("buyer")}: {item.buyer_mobile}</Text>
            </View>
            <View style={[styles.stBadge, { backgroundColor: statusColor(item.status) }]}>
              <Text style={styles.stText}>{String(item.status).toUpperCase()}</Text>
            </View>
          </View>
        )}
      />
    </View>
  );
}

function ChatsTab() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLang();
  const q = useQuery({ queryKey: ["admin-threads"], queryFn: api.adminThreads });

  return (
    <FlatList
      testID="admin-chats-list"
      data={q.data || []}
      keyExtractor={(i) => i.enquiry_id}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 80, gap: spacing.sm }}
      refreshing={q.isFetching}
      onRefresh={q.refetch}
      ListEmptyComponent={q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : <Text style={styles.hint}>{t("no_chats")}</Text>}
      renderItem={({ item }) => (
        <Pressable
          testID={`admin-chat-${item.enquiry_id}`}
          style={styles.row}
          onPress={() => router.push({ pathname: "/admin-chat/[id]", params: { id: item.enquiry_id } })}
        >
          {item.listing_photo ? (
            <Image source={{ uri: fileUrl(item.listing_photo) }} style={styles.catThumb} />
          ) : (
            <View style={[styles.catThumb, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}><Text>🚜</Text></View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle} numberOfLines={1}>{item.buyer_name} ↔ {item.seller_name || t("seller_word")}</Text>
            <Text style={styles.rowSub} numberOfLines={1}>{item.listing_title}</Text>
            <Text style={styles.rowSub} numberOfLines={1}>{item.last_message ? item.last_message : t("no_messages_yet")}</Text>
          </View>
          <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
        </Pressable>
      )}
    />
  );
}

function SettingsTab() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { t } = useLang();
  const q = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const [saving, setSaving] = useState(false);
  const showLocation = q.data?.show_location !== false;

  const onToggle = async (val: boolean) => {
    setSaving(true);
    try {
      await api.adminUpdateSettings({ show_location: val });
      qc.invalidateQueries({ queryKey: ["settings"] });
    } catch {}
    finally { setSaving(false); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 80 }}>
      <Text style={styles.secTitle}>{t("app_settings")}</Text>
      <View style={styles.formCard}>
        <View style={styles.settingRow}>
          <View style={{ flex: 1, paddingRight: spacing.md }}>
            <Text style={styles.settingTitle}>{t("show_location_label")}</Text>
            <Text style={styles.settingDesc}>{t("show_location_desc")}</Text>
          </View>
          {q.isLoading || saving ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : (
            <Switch
              testID="toggle-show-location"
              value={showLocation}
              onValueChange={onToggle}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor={colors.surface}
            />
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  block: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  settingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  settingTitle: { fontSize: 15, fontWeight: "700", color: colors.onSurface },
  settingDesc: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 17 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  segmentWrap: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  segRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm },
  seg: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 36, borderRadius: radius.pill },
  segActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  segText: { fontSize: 13, fontWeight: "700", color: colors.onSurface },
  segTextActive: { color: colors.onBrandPrimary },
  secTitle: { fontSize: 16, fontWeight: "800", color: colors.onSurface, marginTop: spacing.md, marginBottom: spacing.sm },
  formCard: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  row2: { flexDirection: "row", gap: spacing.sm },
  imagePicker: { backgroundColor: colors.surface, borderStyle: "dashed", borderWidth: 2, borderColor: colors.brandPrimary, borderRadius: radius.md, padding: spacing.md, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: spacing.sm, minHeight: 64 },
  imagePickerText: { color: colors.brandPrimary, fontWeight: "700", fontSize: 13 },
  imagePreview: { width: 44, height: 44, borderRadius: radius.sm },
  imagePickedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  catThumb: { width: 36, height: 36, borderRadius: radius.sm },
  label: { fontSize: 12, fontWeight: "700", color: colors.onSurfaceTertiary, marginBottom: 4, marginTop: spacing.sm },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10, color: colors.onSurface, fontSize: 14 },
  pickerWrap: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, overflow: "hidden" },
  err: { color: colors.error, marginTop: spacing.sm, textAlign: "center" },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 12, borderRadius: radius.md, alignItems: "center", marginTop: spacing.md },
  btnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm, marginTop: spacing.sm },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.onSurface },
  rowSub: { fontSize: 12, color: colors.muted },
  iconBtn: { padding: 8 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.sm },
  actionText: { color: "#FFF", fontWeight: "700", fontSize: 12 },
  adminTag: { color: colors.brandSecondary, fontSize: 10, fontWeight: "800" },
  banTag: { color: colors.error, fontSize: 10, fontWeight: "800" },
  searchWrap: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, gap: 6 },
  search: { flex: 1, paddingVertical: 10, color: colors.onSurface, fontSize: 14 },
  filterRow: { flexDirection: "row", gap: spacing.sm, padding: spacing.lg, paddingBottom: 0 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  filterChipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  filterText: { fontSize: 11, fontWeight: "800", color: colors.onSurface },
  filterTextActive: { color: colors.onBrandPrimary },
  listingCard: { flexDirection: "row", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden", alignItems: "center" },
  listingImg: { width: 70, height: 70 },
  channelIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  stBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.sm },
  stText: { color: "#FFF", fontWeight: "800", fontSize: 10 },
  hint: { color: colors.muted, textAlign: "center", padding: spacing.xl },
});
