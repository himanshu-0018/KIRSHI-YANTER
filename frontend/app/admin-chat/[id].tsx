import React from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Image } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import dayjs from "dayjs";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

export default function AdminChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLang();

  const threadQ = useQuery({ queryKey: ["admin-thread", id], queryFn: () => api.adminThread(String(id)), enabled: !!id });
  const msgsQ = useQuery({ queryKey: ["admin-thread-messages", id], queryFn: () => api.adminThreadMessages(String(id)), enabled: !!id });

  if (!user || user.role !== "admin") {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>{t("access_denied")}</Text>
        <Pressable testID="admin-chat-denied-back" onPress={() => router.back()}><Text style={{ color: colors.brandPrimary }}>← {t("back")}</Text></Pressable>
      </View>
    );
  }

  const th = threadQ.data;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="admin-chat-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        {th?.listing_photo ? (
          <Image source={{ uri: fileUrl(th.listing_photo) }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}><Text>🚜</Text></View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{th?.buyer_name} ↔ {th?.seller_name || t("seller_word")}</Text>
          <Text style={styles.listing} numberOfLines={1}>{th?.listing_title}</Text>
        </View>
      </View>

      <View style={styles.readonlyBar}>
        <MaterialDesignIcons name="eye-outline" size={14} color={colors.muted} />
        <Text style={styles.readonlyText}>{t("admin_readonly")}</Text>
      </View>

      <FlatList
        testID="admin-messages-list"
        data={msgsQ.data || []}
        keyExtractor={(m) => m.msg_id}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xl, gap: 6 }}
        ListEmptyComponent={
          msgsQ.isLoading ? (
            <View style={{ padding: spacing.xl }}><ActivityIndicator color={colors.brandPrimary} /></View>
          ) : (
            <View style={styles.empty}><Text style={styles.hint}>{t("no_messages_yet")}</Text></View>
          )
        }
        renderItem={({ item }) => {
          const fromSeller = item.sender_id === th?.seller_id;
          return (
            <View style={[styles.bubbleWrap, fromSeller ? styles.right : styles.left]}>
              <View style={[styles.bubble, fromSeller ? styles.bubbleSeller : styles.bubbleBuyer]}>
                <Text style={[styles.sender, { color: fromSeller ? "rgba(255,255,255,0.85)" : colors.muted }]}>{item.sender_name} · {fromSeller ? t("seller_word") : t("buyer")}</Text>
                <Text style={[styles.msgText, fromSeller ? styles.msgSeller : styles.msgBuyer]}>{item.text}</Text>
                <Text style={[styles.msgTime, fromSeller ? { color: "rgba(255,255,255,0.75)" } : { color: colors.muted }]}>
                  {dayjs(item.created_at).format("DD MMM, HH:mm")}
                </Text>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  thumb: { width: 40, height: 40, borderRadius: radius.sm },
  name: { fontSize: 15, fontWeight: "800", color: colors.onSurface },
  listing: { fontSize: 12, color: colors.muted, marginTop: 1 },
  readonlyBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: spacing.xs, backgroundColor: colors.surfaceTertiary },
  readonlyText: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  bubbleWrap: { flexDirection: "row", marginVertical: 2 },
  left: { justifyContent: "flex-start" },
  right: { justifyContent: "flex-end" },
  bubble: { maxWidth: "82%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  bubbleSeller: { backgroundColor: colors.brandPrimary, borderBottomRightRadius: 4 },
  bubbleBuyer: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  sender: { fontSize: 10, fontWeight: "700", marginBottom: 2, color: colors.muted },
  msgText: { fontSize: 15, lineHeight: 20 },
  msgSeller: { color: colors.onBrandPrimary },
  msgBuyer: { color: colors.onSurface },
  msgTime: { fontSize: 10, marginTop: 4, alignSelf: "flex-end" },
  empty: { alignItems: "center", padding: spacing.xxxl },
  hint: { color: colors.muted, textAlign: "center" },
});
