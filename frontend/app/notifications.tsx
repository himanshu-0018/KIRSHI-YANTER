import React, { useEffect } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

dayjs.extend(relativeTime);

const iconFor = (type: string) => {
  if (type === "request_accepted") return { name: "check-circle", color: colors.success };
  if (type === "request_rejected") return { name: "close-circle", color: colors.error };
  if (type === "request_received") return { name: "bell-ring", color: colors.brandSecondary };
  return { name: "bell", color: colors.brandPrimary };
};

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t } = useLang();

  const q = useQuery({ queryKey: ["notifications"], queryFn: api.notifications, enabled: !!user });

  // Mark all read when screen opens.
  useEffect(() => {
    if (!user) return;
    api.markNotificationsRead().then(() => {
      qc.invalidateQueries({ queryKey: ["notifications-unread"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    }).catch(() => {});
  }, [user, qc]);

  if (!user) {
    router.replace("/phone-login");
    return null;
  }

  const open = async (item: any) => {
    try { await api.markNotificationRead(item.notif_id); } catch {}
    qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    const url = item?.data?.action_url;
    if (url) router.push(url as any);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="notifications-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>{t("notifications")}</Text>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        testID="notifications-list"
        data={q.data || []}
        keyExtractor={(i) => i.notif_id}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={
          q.isLoading ? <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 32 }} /> : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 48 }}>🔔</Text>
              <Text style={styles.emptyTitle}>{t("no_notifications")}</Text>
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        renderItem={({ item }) => {
          const ic = iconFor(item.type);
          return (
            <Pressable testID={`notif-${item.notif_id}`} style={[styles.row, !item.read && styles.rowUnread]} onPress={() => open(item)}>
              <View style={[styles.iconWrap, { backgroundColor: colors.surfaceTertiary }]}>
                <MaterialDesignIcons name={ic.name as any} size={22} color={ic.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.notifTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.notifBody} numberOfLines={2}>{item.body}</Text>
                <Text style={styles.time}>{dayjs(item.created_at).fromNow()}</Text>
              </View>
              {!item.read && <View style={styles.dot} />}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface },
  rowUnread: { backgroundColor: colors.brandTertiary },
  iconWrap: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  notifTitle: { fontSize: 15, fontWeight: "800", color: colors.onSurface },
  notifBody: { fontSize: 13, color: colors.muted, marginTop: 2, lineHeight: 18 },
  time: { fontSize: 11, color: colors.muted, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandPrimary },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: 74 },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.onSurface, marginTop: spacing.md },
});
