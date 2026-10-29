import React, { useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Linking, Dimensions, FlatList } from "react-native";
import { Image } from "expo-image";
import { ImageViewer } from "@/src/components/image-viewer";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { LinearGradient } from "expo-linear-gradient";
import { api, fileUrl } from "@/src/api";
import { useLang } from "@/src/i18n";
import { useConfirm } from "@/src/confirm";
import { useToast } from "@/src/toast";
import { ReportSheet, type ReportReason } from "@/src/components/report-sheet";
import { detailLabel, detailValue } from "@/src/schemas";
import { useFavorites } from "@/src/favorites-context";
import { translateApiError } from "@/src/errors";
import { useAuth } from "@/src/auth-context";
import { colors, spacing, radius } from "@/src/theme";

const W = Dimensions.get("window").width;

export default function ListingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { t, lang } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const { isFav, toggle } = useFavorites();
  const [idx, setIdx] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [requesting, setRequesting] = useState<string | null>(null);
  const flatRef = useRef<FlatList>(null);

  const q = useQuery({ queryKey: ["listing", id], queryFn: () => api.getListing(String(id)) });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const ownerId = q.data?.owner_id;
  const sellerQ = useQuery({
    queryKey: ["seller", ownerId],
    queryFn: () => api.sellerProfile(String(ownerId)),
    enabled: !!ownerId,
  });
  const { confirm } = useConfirm();
  const [reportOpen, setReportOpen] = useState(false);

  const sendReport = async (reason: ReportReason) => {
    setReportOpen(false);
    if (!q.data) return;
    try {
      const res = await api.reportContent({ target_type: "listing", target_id: q.data.listing_id, reason });
      toast.show(res?.duplicate ? t("report_already") : t("report_sent"), "success");
    } catch (e: any) {
      toast.show(translateApiError(e, t), "error");
    }
  };

  const blockSeller = async () => {
    if (!user) { router.push("/phone-login"); return; }
    const ok = await confirm({
      title: t("block_seller"),
      message: t("block_confirm"),
      confirmLabel: t("block_seller"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok || !ownerId) return;
    try {
      await api.blockUser(String(ownerId));
      toast.show(t("blocked_ok"), "success");
      router.back();
    } catch (e: any) {
      toast.show(translateApiError(e, t), "error");
    }
  };
  const showLocation = settingsQ.data?.show_location !== false;

  const l0 = q.data;
  const isOwner0 = !!user && !!l0 && user.user_id === l0.owner_id;
  const reqQ = useQuery({
    queryKey: ["listing-requests", id],
    queryFn: () => api.requestsForListing(String(id)),
    enabled: !!user && !!l0 && !isOwner0,
    refetchInterval: 8000,
  });

  if (q.isLoading) {
    return <View style={styles.loading}><ActivityIndicator color={colors.brandPrimary} size="large" /></View>;
  }
  if (!q.data) {
    return (
      <View style={styles.loading}>
        <Text>{t("listing_not_found")}</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}><Text style={{ color: colors.brandPrimary }}>← {t("back")}</Text></Pressable>
      </View>
    );
  }
  const l = q.data;
  const photos: string[] = l.photos || [];
  const isOwner = user?.user_id === l.owner_id;
  const sellerTypeLabel = l.seller_type === "Farmer" ? t("farmer")
    : l.seller_type === "Dealer" ? t("dealer")
    : l.seller_type === "Other" ? t("other")
    : l.seller_type;

  // Latest request status per channel (call / whatsapp).
  const requests = reqQ.data || [];
  const statusFor = (channel: "call" | "whatsapp"): string | null => {
    const r = requests.find((x: any) => x.channel === channel);
    return r ? r.status : null;
  };

  const sendRequest = async (channel: "call" | "whatsapp") => {
    if (!user) { router.push("/phone-login"); return; }
    setRequesting(channel);
    try {
      await api.createContactRequest(String(id), channel);
      await qc.invalidateQueries({ queryKey: ["listing-requests", id] });
      toast.show(t("request_sent"), "success");
    } catch (e: any) {
      toast.show(String(e?.message || t("request_failed")), "error");
    } finally { setRequesting(null); }
  };

  const callSeller = () => Linking.openURL(`tel:${l.seller_mobile}`);
  const waSeller = () => {
    const mob = String(l.seller_mobile).replace(/\D/g, "");
    const msg = encodeURIComponent(`Hi, I'm interested in your ${l.title}`);
    Linking.openURL(`https://wa.me/${mob}?text=${msg}`);
  };

  const shareWhatsApp = () => {
    const lines = [
      `${t("share_msg_intro")}:`,
      `*${l.title}*`,
      `₹ ${Number(l.price).toLocaleString("en-IN")}${l.negotiable ? ` (${t("negotiable")})` : ""}`,
      showLocation ? `📍 ${l.village}, ${l.district}${l.state ? `, ${l.state}` : ""}` : "",
    ].filter(Boolean);
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`);
  };

  const renderContactBtn = (channel: "call" | "whatsapp") => {
    const isWa = channel === "whatsapp";
    const status = statusFor(channel);
    const baseColor = isWa ? "#25D366" : colors.brandPrimary;
    const iconName = isWa ? "whatsapp" : "phone";
    const label = isWa ? t("whatsapp") : t("call");

    if (status === "accepted") {
      return (
        <Pressable testID={`${channel}-btn`} onPress={isWa ? waSeller : callSeller} style={[styles.contactBtn, { backgroundColor: baseColor }]}>
          <MaterialDesignIcons name={iconName} size={20} color="#FFF" />
          <Text style={styles.contactText}>{label}</Text>
        </Pressable>
      );
    }
    if (status === "pending") {
      return (
        <View testID={`${channel}-pending`} style={[styles.contactBtn, styles.pendingBtn]}>
          <MaterialDesignIcons name="clock-outline" size={18} color={colors.muted} />
          <Text style={styles.pendingText} numberOfLines={1}>{t("pending")}</Text>
        </View>
      );
    }
    // null or rejected → allow (re)request
    return (
      <Pressable
        testID={`request-${channel}-btn`}
        onPress={() => sendRequest(channel)}
        disabled={requesting === channel}
        style={[styles.contactBtn, { backgroundColor: baseColor }]}
      >
        {requesting === channel ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <>
            <MaterialDesignIcons name={status === "rejected" ? "lock" : iconName} size={18} color="#FFF" />
            <Text style={styles.contactText} numberOfLines={1}>{status === "rejected" ? t("request_again") : t("request_contact")}</Text>
          </>
        )}
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <View style={{ height: W * 0.75, backgroundColor: colors.surfaceTertiary }}>
          {photos.length > 0 ? (
            <FlatList
              ref={flatRef}
              data={photos}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(p) => p}
              onMomentumScrollEnd={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / W))}
              renderItem={({ item, index }) => (
                <Pressable testID={`detail-photo-${index}`} onPress={() => { setViewerIndex(index); setViewerOpen(true); }}>
                  <Image source={{ uri: fileUrl(item) }} style={{ width: W, height: W * 0.75 }} contentFit="contain" />
                </Pressable>
              )}
            />
          ) : (
            <View style={{ alignItems: "center", justifyContent: "center", flex: 1 }}><Text style={{ fontSize: 88 }}>🚜</Text></View>
          )}
          <LinearGradient colors={["rgba(0,0,0,0.5)", "transparent"]} style={styles.topScrim} pointerEvents="none" />
          <Pressable testID="detail-back" onPress={() => router.back()} style={[styles.backBtn, { top: insets.top + 8 }]}>
            <MaterialDesignIcons name="arrow-left" size={24} color="#FFF" />
          </Pressable>
          {user && (
            <Pressable
              testID="detail-fav-btn"
              onPress={() => toggle(String(id))}
              style={[styles.backBtn, { top: insets.top + 8, right: 12, left: undefined }]}
            >
              <MaterialDesignIcons name={isFav(String(id)) ? "heart" : "heart-outline"} size={22} color={isFav(String(id)) ? colors.error : "#FFF"} />
            </Pressable>
          )}
          {photos.length > 1 && (
            <View style={styles.dots}>
              {photos.map((_, i) => <View key={i} style={[styles.dot, i === idx && styles.dotActive]} />)}
            </View>
          )}
        </View>

        <View style={{ padding: spacing.lg }}>
          <Text style={styles.price}>₹ {Number(l.price).toLocaleString("en-IN")} {l.negotiable && <Text style={styles.neg}>({t("negotiable")})</Text>}</Text>
          <Text style={styles.title}>{l.title}</Text>
          {showLocation && (
            <View style={styles.locRow}>
              <MaterialDesignIcons name="map-marker" size={16} color={colors.muted} />
              <Text style={styles.loc}>{l.village}, {l.district}{l.state ? `, ${l.state}` : ""}</Text>
            </View>
          )}

          <Pressable testID="share-whatsapp-btn" onPress={shareWhatsApp} style={styles.shareBtn}>
            <MaterialDesignIcons name="whatsapp" size={20} color="#25D366" />
            <Text style={styles.shareText}>{t("share_whatsapp")}</Text>
          </Pressable>

          <Text style={styles.sec}>{t("details")}</Text>
          <View style={styles.specGrid}>
            {Object.entries(l.details || {}).map(([k, v]) => (
              v ? (
                <View key={k} style={styles.specCell}>
                  <Text style={styles.specKey}>{detailLabel(k, lang)}</Text>
                  <Text style={styles.specVal}>{detailValue(v, lang)}</Text>
                </View>
              ) : null
            ))}
          </View>

          <Text style={styles.sec}>{t("about_seller")}</Text>
          <View style={styles.seller}>
            <View style={styles.sellerTop}>
              {sellerQ.data?.avatar ? (
                <Image source={{ uri: fileUrl(sellerQ.data.avatar) }} style={styles.sellerAvatarImg} />
              ) : (
                <View style={styles.sellerAvatar}>
                  <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 18 }}>
                    {(sellerQ.data?.name || l.seller_name || "?").charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.sellerName} numberOfLines={1}>
                  {sellerQ.data?.name || l.seller_name}
                </Text>
                <Text style={styles.sellerType}>{sellerTypeLabel}</Text>
                {showLocation && !!(sellerQ.data?.village || sellerQ.data?.district) && (
                  <Text style={styles.sellerArea} numberOfLines={1}>
                    📍 {[sellerQ.data?.village, sellerQ.data?.district].filter(Boolean).join(", ")}
                  </Text>
                )}
              </View>
              <Pressable
                testID="seller-open"
                onPress={() => router.push({ pathname: "/seller/[id]", params: { id: String(l.owner_id) } })}
                style={styles.sellerMore}
              >
                <MaterialDesignIcons name="chevron-right" size={22} color={colors.muted} />
              </Pressable>
            </View>

            {/* stats: contact details are never shown here */}
            <Pressable
              testID="seller-deals-stat"
              style={styles.sellerStats}
              onPress={() => router.push({ pathname: "/seller/[id]", params: { id: String(l.owner_id) } })}
            >
              <View style={styles.statCell}>
                <Text style={styles.statNum}>{sellerQ.data?.total_deals ?? 0}</Text>
                <Text style={styles.statLabel}>{t("deals_published")}</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCell}>
                <Text style={styles.statNum}>{sellerQ.data?.active_listings ?? 0}</Text>
                <Text style={styles.statLabel}>{t("active_listings")}</Text>
              </View>
              <MaterialDesignIcons name="chart-box-outline" size={18} color={colors.brandPrimary} />
            </Pressable>

            {!!user && String(ownerId) !== user.user_id && (
              <View style={styles.safetyRow}>
                <Pressable testID="report-listing" onPress={() => setReportOpen(true)} hitSlop={6}>
                  <Text style={styles.safetyLink}>{t("report")}</Text>
                </Pressable>
                <Text style={styles.safetyDot}>•</Text>
                <Pressable testID="block-seller" onPress={blockSeller} hitSlop={6}>
                  <Text style={styles.safetyLink}>{t("block_seller")}</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        {!isOwner && (
          <Pressable
            testID="chat-btn"
            onPress={async () => {
              if (!user) { router.push("/phone-login"); return; }
              try {
                const th = await api.startThread(String(id));
                router.push({ pathname: "/chat/[id]", params: { id: th.enquiry_id } });
              } catch { /* ignore */ }
            }}
            style={[styles.contactBtn, { backgroundColor: colors.brandSecondary }]}
          >
            <MaterialDesignIcons name="chat" size={20} color="#FFF" />
            <Text style={styles.contactText}>{t("chat")}</Text>
          </Pressable>
        )}
        {!isOwner && renderContactBtn("call")}
        {!isOwner && l.whatsapp && renderContactBtn("whatsapp")}
        {isOwner && (
          <View style={styles.ownerNote}>
            <MaterialDesignIcons name="information-outline" size={18} color={colors.muted} />
            <Text style={styles.ownerNoteText}>{t("own_listing_note")}</Text>
          </View>
        )}
      </View>

      <ImageViewer
        visible={viewerOpen}
        images={photos.map((p) => fileUrl(p))}
        initialIndex={viewerIndex}
        onClose={() => setViewerOpen(false)}
      />

      <ReportSheet visible={reportOpen} onClose={() => setReportOpen(false)} onSubmit={sendReport} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  topScrim: { position: "absolute", top: 0, left: 0, right: 0, height: 90 },
  backBtn: { position: "absolute", left: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 10, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.5)" },
  dotActive: { backgroundColor: "#FFF", width: 18 },
  price: { fontSize: 28, fontWeight: "800", color: colors.brandPrimary },
  neg: { fontSize: 14, fontWeight: "600", color: colors.muted },
  title: { fontSize: 20, fontWeight: "700", color: colors.onSurface, marginTop: 4 },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.sm },
  loc: { fontSize: 14, color: colors.muted },
  shareBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8, marginTop: spacing.md, paddingHorizontal: spacing.md, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: "#25D366", backgroundColor: colors.surfaceSecondary },
  shareText: { fontSize: 14, fontWeight: "700", color: colors.onSurface },
  sec: { fontSize: 18, fontWeight: "800", color: colors.onSurface, marginTop: spacing.xl, marginBottom: spacing.md },
  specGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  specCell: { width: "48%", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm },
  specKey: { fontSize: 11, color: colors.muted, textTransform: "capitalize" },
  specVal: { fontSize: 14, fontWeight: "700", color: colors.onSurface, marginTop: 2 },
  seller: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  sellerTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  sellerMore: { padding: 4 },
  sellerArea: { fontSize: 12, color: colors.muted, marginTop: 3 },
  sellerStats: { flexDirection: "row", alignItems: "center", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider, gap: spacing.md },
  statCell: { alignItems: "center", minWidth: 92 },
  statNum: { fontSize: 18, fontWeight: "800", color: colors.brandPrimary },
  statLabel: { fontSize: 11, color: colors.muted, marginTop: 1 },
  statDivider: { width: 1, height: 26, backgroundColor: colors.divider },
  safetyRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider },
  safetyLink: { fontSize: 12, color: colors.error, fontWeight: "600" },
  safetyDot: { fontSize: 12, color: colors.muted },
  sellerAvatarImg: { width: 48, height: 48, borderRadius: 24 },
  sellerAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brandSecondary, alignItems: "center", justifyContent: "center" },
  sellerName: { fontSize: 16, fontWeight: "700", color: colors.onSurface },
  sellerType: { fontSize: 12, color: colors.muted, marginTop: 2 },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surfaceSecondary, borderTopWidth: 1, borderTopColor: colors.border },
  contactBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14, borderRadius: radius.lg },
  contactText: { color: "#FFF", fontWeight: "800", fontSize: 15 },
  pendingBtn: { backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border },
  pendingText: { color: colors.muted, fontWeight: "800", fontSize: 13 },
  ownerNote: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14 },
  ownerNoteText: { color: colors.muted, fontWeight: "600", fontSize: 13, flexShrink: 1 },
});
