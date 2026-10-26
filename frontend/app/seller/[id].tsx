import React from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import dayjs from "dayjs";
import { api, fileUrl } from "@/src/api";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

/** Public seller page: name, area, how long they have been here, and their ads. */
export default function SellerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLang();

  const sellerQ = useQuery({ queryKey: ["seller", id], queryFn: () => api.sellerProfile(String(id)), enabled: !!id });
  const listingsQ = useQuery({
    queryKey: ["seller-listings", id],
    queryFn: () => api.listings({ seller_id: String(id) }),
    enabled: !!id,
  });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const showLocation = settingsQ.data?.show_location !== false;

  const s = sellerQ.data;
  const initial = (s?.name || "?").trim().charAt(0).toUpperCase();
  const area = [s?.village, s?.district, s?.state].filter(Boolean).join(", ");

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="seller-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>{t("seller_profile")}</Text>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        testID="seller-listings"
        data={listingsQ.data || []}
        keyExtractor={(i: any) => i.listing_id}
        numColumns={2}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        windowSize={7}
        columnWrapperStyle={{ gap: spacing.md, paddingHorizontal: spacing.lg }}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }}
        ListHeaderComponent={
          <View style={{ padding: spacing.lg }}>
            {sellerQ.isLoading ? (
              <ActivityIndicator color={colors.brandPrimary} />
            ) : (
              <View style={styles.card}>
                <View style={styles.headRow}>
                  {s?.avatar ? (
                    <Image source={{ uri: fileUrl(s.avatar) }} style={styles.avatar}  contentFit="cover" cachePolicy="memory-disk" transition={100}
              />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Text style={styles.avatarText}>{initial}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>{s?.name || t("seller_word")}</Text>
                    {showLocation && !!area && (
                      <View style={styles.locRow}>
                        <MaterialDesignIcons name="map-marker" size={13} color={colors.muted} />
                        <Text style={styles.loc} numberOfLines={1}>{area}</Text>
                      </View>
                    )}
                    {!!s?.member_since && (
                      <Text style={styles.since}>
                        {t("member_since")} {dayjs(s.member_since).format("MMM YYYY")}
                      </Text>
                    )}
                  </View>
                </View>

                <View style={styles.statsRow}>
                  <View style={styles.stat}>
                    <Text style={styles.statNum}>{s?.total_deals ?? 0}</Text>
                    <Text style={styles.statLabel}>{t("deals_published")}</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.stat}>
                    <Text style={styles.statNum}>{s?.active_listings ?? 0}</Text>
                    <Text style={styles.statLabel}>{t("active_listings")}</Text>
                  </View>
                </View>
              </View>
            )}
            <Text style={styles.listTitle}>{t("their_listings")}</Text>
          </View>
        }
        ListEmptyComponent={
          listingsQ.isLoading ? (
            <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xl }} />
          ) : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 40 }}>📦</Text>
              <Text style={styles.emptyText}>{t("no_seller_listings")}</Text>
            </View>
          )
        }
        renderItem={({ item }: any) => (
          <Pressable
            testID={`seller-listing-${item.listing_id}`}
            style={styles.listingCard}
            onPress={() => router.push({ pathname: "/listing/[id]", params: { id: item.listing_id } })}
          >
            {item.photos?.[0] ? (
              <Image source={{ uri: fileUrl(item.photos[0]) }} style={styles.listingImg}  contentFit="cover" cachePolicy="memory-disk" transition={100}
              />
            ) : (
              <View style={[styles.listingImg, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}>
                <Text style={{ fontSize: 30 }}>🚜</Text>
              </View>
            )}
            <View style={{ padding: spacing.sm }}>
              <Text style={styles.price}>₹ {Number(item.price).toLocaleString("en-IN")}</Text>
              <Text style={styles.listingTitle} numberOfLines={2}>{item.title}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.onSurface },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  headRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.onBrandPrimary, fontSize: 26, fontWeight: "800" },
  name: { fontSize: 18, fontWeight: "800", color: colors.onSurface },
  locRow: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 },
  loc: { fontSize: 13, color: colors.muted, flex: 1 },
  since: { fontSize: 12, color: colors.muted, marginTop: 3 },
  statsRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, paddingVertical: spacing.md },
  stat: { flex: 1, alignItems: "center" },
  statNum: { fontSize: 20, fontWeight: "800", color: colors.brandPrimary },
  statLabel: { fontSize: 12, color: colors.muted, marginTop: 2 },
  statDivider: { width: 1, height: 30, backgroundColor: colors.divider },
  listTitle: { fontSize: 16, fontWeight: "800", color: colors.onSurface, marginTop: spacing.lg },
  listingCard: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  listingImg: { width: "100%", height: 120, backgroundColor: colors.surfaceTertiary },
  price: { fontSize: 16, fontWeight: "800", color: colors.brandPrimary },
  listingTitle: { fontSize: 13, color: colors.onSurface, marginTop: 2, minHeight: 32 },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyText: { fontSize: 14, color: colors.muted, marginTop: spacing.sm },
});
