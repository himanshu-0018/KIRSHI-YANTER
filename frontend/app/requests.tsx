import React, { useState } from "react";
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
import { useToast } from "@/src/toast";
import { colors, spacing, radius } from "@/src/theme";

dayjs.extend(relativeTime);

type Seg = "received" | "sent";

export default function RequestsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t } = useLang();
  const toast = useToast();
  const [seg, setSeg] = useState<Seg>("received");
  const [acting, setActing] = useState<string | null>(null);

  const receivedQ = useQuery({ queryKey: ["requests-incoming"], queryFn: api.incomingRequests, enabled: !!user, refetchInterval: 10000 });
  const sentQ = useQuery({ queryKey: ["requests-mine"], queryFn: api.myRequests, enabled: !!user, refetchInterval: 10000 });

  useFocusEffect(
    React.useCallback(() => {
      if (user) {
        qc.invalidateQueries({ queryKey: ["requests-incoming"] });
        qc.invalidateQueries({ queryKey: ["requests-mine"] });
        qc.invalidateQueries({ queryKey: ["requests-pending-count"] });
      }
    }, [qc, user]),
  );

  if (!user) {
    router.replace("/phone-login");
    return null;
  }

  const act = async (id: string, action: "accept" | "reject") => {
    setActing(id + action);
    try {
      await api.actOnRequest(id, action);
      await qc.invalidateQueries({ queryKey: ["requests-incoming"] });
      qc.invalidateQueries({ queryKey: ["requests-pending-count"] });
      toast.show(action === "accept" ? t("request_accepted_toast") : t("request_rejected_toast"), action === "accept" ? "success" : "info");
    } catch (e: any) {
      toast.show(String(e?.message || ""), "error");
    } finally { setActing(null); }
  };

  const statusColor = (s: string) => (s === "accepted" ? colors.success : s === "rejected" ? colors.error : colors.brandSecondary);
  const statusLabel = (s: string) => (s === "accepted" ? t("accepted") : s === "rejected" ? t("rejected") : t("pending"));

  const data = seg === "received" ? receivedQ.data || [] : sentQ.data || [];
  const loading = seg === "received" ? receivedQ.isLoading : sentQ.isLoading;
  const fetching = seg === "received" ? receivedQ.isFetching : sentQ.isFetching;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="requests-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>{t("contact_requests")}</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.segRow}>
        <Pressable testID="seg-received" onPress={() => setSeg("received")} style={[styles.seg, seg === "received" && styles.segActive]}>
          <Text style={[styles.segText, seg === "received" && styles.segTextActive]}>{t("received")}</Text>
        </Pressable>
        <Pressable testID="seg-sent" onPress={() => setSeg("sent")} style={[styles.seg, seg === "sent" && styles.segActive]}>
          <Text style={[styles.segText, seg === "sent" && styles.segTextActive]}>{t("sent")}</Text>
        </Pressable>
      </View>

      <FlatList
        testID="requests-list"
        data={data}
        keyExtractor={(i) => i.request_id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }}
        refreshing={fetching}
        onRefresh={() => (seg === "received" ? receivedQ.refetch() : sentQ.refetch())}
        ListEmptyComponent={
          loading ? <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 32 }} /> : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 48 }}>📨</Text>
              <Text style={styles.emptyTitle}>{seg === "received" ? t("no_requests_received") : t("no_requests_sent")}</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            testID={`request-${item.request_id}`}
            style={styles.card}
            onPress={() => router.push({ pathname: "/listing/[id]", params: { id: item.listing_id } })}
          >
            <View style={styles.cardTop}>
              {item.listing_photo ? (
                <Image source={{ uri: fileUrl(item.listing_photo) }} style={styles.thumb}  contentFit="cover" cachePolicy="memory-disk" transition={100}
              />
              ) : (
                <View style={[styles.thumb, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}><Text style={{ fontSize: 22 }}>🚜</Text></View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.listingTitle} numberOfLines={1}>{item.listing_title}</Text>
                <View style={styles.chRow}>
                  <MaterialDesignIcons name={item.channel === "whatsapp" ? "whatsapp" : "phone"} size={14} color={item.channel === "whatsapp" ? "#25D366" : colors.brandPrimary} />
                  <Text style={styles.chText}>{item.channel === "whatsapp" ? t("whatsapp") : t("call")}</Text>
                  <Text style={styles.who} numberOfLines={1}>
                    {seg === "received" ? `· ${item.buyer_name}` : `· ${item.seller_name || t("seller_word")}`}
                  </Text>
                </View>
              </View>
              <View style={[styles.stBadge, { backgroundColor: statusColor(item.status) }]}>
                <Text style={styles.stText}>{statusLabel(item.status)}</Text>
              </View>
            </View>

            {seg === "received" && item.status === "pending" && (
              <View style={styles.actionRow}>
                <Pressable
                  testID={`reject-${item.request_id}`}
                  onPress={() => act(item.request_id, "reject")}
                  disabled={!!acting}
                  style={[styles.actBtn, styles.rejectBtn]}
                >
                  {acting === item.request_id + "reject" ? <ActivityIndicator color={colors.error} /> : <Text style={styles.rejectText}>{t("reject")}</Text>}
                </Pressable>
                <Pressable
                  testID={`accept-${item.request_id}`}
                  onPress={() => act(item.request_id, "accept")}
                  disabled={!!acting}
                  style={[styles.actBtn, styles.acceptBtn]}
                >
                  {acting === item.request_id + "accept" ? <ActivityIndicator color="#FFF" /> : <Text style={styles.acceptText}>{t("accept")}</Text>}
                </Pressable>
              </View>
            )}

            {seg === "received" && item.status === "accepted" && (
              <Text style={styles.sharedNote}>{t("contact_shared")}: {item.buyer_mobile}</Text>
            )}
            {seg === "sent" && item.status === "accepted" && (
              <Text style={styles.sharedNote}>{t("you_can_now_contact")}</Text>
            )}

            <Text style={styles.time}>{dayjs(item.created_at).fromNow()}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  segRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface },
  seg: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingVertical: 10, borderRadius: radius.pill, alignItems: "center" },
  segActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  segText: { fontSize: 14, fontWeight: "700", color: colors.onSurface },
  segTextActive: { color: colors.onBrandPrimary },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: 54, height: 54, borderRadius: radius.sm },
  listingTitle: { fontSize: 15, fontWeight: "800", color: colors.onSurface },
  chRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  chText: { fontSize: 12, fontWeight: "700", color: colors.onSurfaceTertiary },
  who: { fontSize: 12, color: colors.muted, flex: 1 },
  stBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.sm },
  stText: { color: "#FFF", fontWeight: "800", fontSize: 10 },
  actionRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  actBtn: { flex: 1, paddingVertical: 11, borderRadius: radius.md, alignItems: "center" },
  acceptBtn: { backgroundColor: colors.success },
  acceptText: { color: "#FFF", fontWeight: "800", fontSize: 14 },
  rejectBtn: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.error },
  rejectText: { color: colors.error, fontWeight: "800", fontSize: 14 },
  sharedNote: { marginTop: spacing.sm, fontSize: 13, fontWeight: "700", color: colors.success },
  time: { fontSize: 11, color: colors.muted, marginTop: spacing.sm },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.onSurface, marginTop: spacing.md, textAlign: "center" },
});
