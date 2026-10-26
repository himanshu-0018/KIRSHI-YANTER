import React, { useEffect } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

dayjs.extend(relativeTime);

export default function EnquiriesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t } = useLang();

  const q = useQuery({
    queryKey: ["threads"],
    queryFn: api.listThreads,
    enabled: !!user,
    refetchInterval: 10000,
  });

  useFocusEffect(
    React.useCallback(() => {
      if (user) qc.invalidateQueries({ queryKey: ["threads"] });
    }, [qc, user]),
  );

  useEffect(() => {
    // Clear legacy enquiries read flag
    if (!user) return;
    (async () => {
      try { await api.markEnquiriesRead(); } catch { /* ignore */ }
    })();
  }, [user]);

  if (!user) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + spacing.xl }]}>
        <Text style={styles.hint}>{t("login_to_messages")}</Text>
        <Pressable testID="threads-goto-login" style={styles.btn} onPress={() => router.push("/phone-login")}>
          <Text style={styles.btnText}>{t("login")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="threads-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.title}>{t("enquiries")}</Text>
          <Text style={styles.subtitle}>{t("enquiries_desc")}</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        testID="threads-list"
        data={q.data || []}
        keyExtractor={(i) => i.enquiry_id}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={
          q.isLoading ? <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 32 }} /> : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 48 }}>💬</Text>
              <Text style={styles.emptyTitle}>{t("no_enquiries")}</Text>
              <Text style={styles.emptyDesc}>{t("no_enquiries_desc")}</Text>
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        renderItem={({ item }) => {
          const unread = item.unread_count > 0;
          const subtitle = item.last_message
            ? `${item.last_sender_id === user.user_id ? t("you") + ": " : ""}${item.last_message}`
            : item.channel === "call"
              ? t("via_call")
              : item.channel === "whatsapp"
                ? t("via_whatsapp")
                : t("say_hi");
          return (
            <Pressable
              testID={`thread-${item.enquiry_id}`}
              style={styles.row}
              onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.enquiry_id } })}
            >
              {item.listing_photo ? (
                <Image source={{ uri: fileUrl(item.listing_photo) }} style={styles.thumb}  contentFit="cover" cachePolicy="memory-disk" transition={100}
              />
              ) : (
                <View style={[styles.thumb, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}>
                  <Text style={{ fontSize: 20 }}>🚜</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <View style={styles.rowTop}>
                  <Text style={[styles.name, unread && { color: colors.brandPrimary }]} numberOfLines={1}>
                    {item.other_name}
                    <Text style={styles.role}>  · {item.role === "seller" ? t("buyer") : t("seller_word")}</Text>
                  </Text>
                  <Text style={styles.time}>{dayjs(item.last_message_at || item.created_at).fromNow(true)}</Text>
                </View>
                <Text style={styles.listingRef} numberOfLines={1}>{item.listing_title}</Text>
                <View style={styles.rowBot}>
                  <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>{subtitle}</Text>
                  {unread && (
                    <View style={styles.unreadBadge} testID={`unread-${item.enquiry_id}`}>
                      <Text style={styles.unreadBadgeText}>{item.unread_count}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface },
  thumb: { width: 54, height: 54, borderRadius: radius.sm },
  rowTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { fontSize: 15, fontWeight: "800", color: colors.onSurface, flex: 1 },
  role: { fontSize: 11, color: colors.muted, fontWeight: "600" },
  time: { fontSize: 11, color: colors.muted },
  listingRef: { fontSize: 12, color: colors.brandPrimary, fontWeight: "600", marginTop: 2 },
  rowBot: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 2 },
  preview: { flex: 1, fontSize: 13, color: colors.muted },
  previewUnread: { color: colors.onSurface, fontWeight: "700" },
  unreadBadge: { backgroundColor: colors.brandPrimary, borderRadius: radius.pill, minWidth: 20, height: 20, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unreadBadgeText: { color: colors.onBrandPrimary, fontSize: 11, fontWeight: "800" },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: 74 },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.onSurface, marginTop: spacing.md, textAlign: "center" },
  emptyDesc: { fontSize: 14, color: colors.muted, marginTop: spacing.xs, textAlign: "center" },
  hint: { fontSize: 15, color: colors.muted, marginBottom: spacing.md },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 14, paddingHorizontal: 32, borderRadius: radius.lg },
  btnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
