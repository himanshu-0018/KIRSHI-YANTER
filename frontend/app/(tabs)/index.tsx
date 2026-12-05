import React, { useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, ScrollView, RefreshControl, ActivityIndicator, BackHandler, Platform } from "react-native";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl } from "@/src/api";
import { colors, spacing, radius } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { useFavorites } from "@/src/favorites-context";
import { useAuth } from "@/src/auth-context";
import { useDebounced } from "@/src/use-debounced";
import { useConfirm } from "@/src/confirm";

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, lang } = useLang();
  const { user } = useAuth();
  const { isFav, toggle } = useFavorites();
  const { confirm } = useConfirm();

  // Android back on the home screen used to close the app instantly, which made
  // accidental exits easy. Ask first, and only while Home is the focused tab.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        confirm({
          title: t("exit_title"),
          message: t("exit_message"),
          confirmLabel: t("exit"),
          cancelLabel: t("cancel"),
          destructive: true,
        }).then((ok) => {
          if (ok) BackHandler.exitApp();
        });
        return true; // handled - don't exit immediately
      });
      return () => sub.remove();
    }, [confirm, t]),
  );
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // The input updates immediately; the API is only asked once typing pauses.
  const query = useDebounced(search, 350);

  const catsQ = useQuery({ queryKey: ["categories"], queryFn: api.categories });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const showLocation = settingsQ.data?.show_location !== false;
  const notifQ = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: api.notificationsUnread,
    enabled: !!user,
    refetchInterval: 15000,
  });
  const notifCount = notifQ.data?.count ?? 0;
  const listingsQ = useQuery({
    queryKey: ["listings", category, query],
    queryFn: () => api.listings({ category: category || undefined, q: query || undefined }),
  });

  const onRefresh = useCallback(() => { listingsQ.refetch(); catsQ.refetch(); }, [listingsQ, catsQ]);

  const header = useMemo(() => (
    <View>
      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <View>
          <Text style={styles.appName}>🌾 {t("app_name")}</Text>
          <Text style={styles.sub}>{t("tagline")}</Text>
        </View>
        <View style={styles.headerActions}>
          {user && (
            <Pressable testID="header-notif-btn" onPress={() => router.push("/notifications")} hitSlop={8}>
              <MaterialDesignIcons name="bell-outline" size={30} color={colors.brandPrimary} />
              {notifCount > 0 && (
                <View style={styles.notifBadge} testID="notif-badge">
                  <Text style={styles.notifBadgeText}>{notifCount > 99 ? "99+" : notifCount}</Text>
                </View>
              )}
            </Pressable>
          )}
          <Pressable testID="header-profile-btn" onPress={() => router.push("/(tabs)/profile")}>
            <MaterialDesignIcons name="account-circle" size={36} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <MaterialDesignIcons name="magnify" size={22} color={colors.muted} />
        <TextInput
          testID="home-search-input"
          style={styles.search}
          placeholder={t("search_placeholder")}
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
      </View>

      <Text style={styles.sectionTitle}>{t("categories")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <Pressable
          testID="chip-all"
          onPress={() => setCategory(null)}
          style={[styles.chip, !category && styles.chipActive]}
        >
          <Text style={[styles.chipText, !category && styles.chipTextActive]}>{t("all")}</Text>
        </Pressable>
        {catsQ.data?.map((c: any) => (
          <Pressable
            key={c.key}
            testID={`chip-${c.key}`}
            onPress={() => setCategory(category === c.key ? null : c.key)}
            style={[styles.chip, category === c.key && styles.chipActive]}
          >
            {c.image ? (
              <Image source={{ uri: fileUrl(c.image) }} style={styles.chipImg} contentFit="cover" cachePolicy="memory-disk" recyclingKey={c.key} />
            ) : (
              <Text style={styles.chipEmoji}>{c.emoji}</Text>
            )}
            <Text style={[styles.chipText, category === c.key && styles.chipTextActive]}>
              {lang === "hi" ? c.label_hi : c.label_en}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Text style={styles.sectionTitle}>{t("latest_listings")}</Text>
    </View>
  ), [insets.top, t, lang, user, notifCount, category, search, catsQ.data, showLocation]);

  const openListing = useCallback(
    (id: string) => router.push({ pathname: "/listing/[id]", params: { id } }),
    [router],
  );
  const keyExtractor = useCallback((it: any) => it.listing_id, []);

  const renderItem = useCallback(
    ({ item }: any) => (
      <ListingCard
        item={item}
        fav={isFav(item.listing_id)}
        showHeart={!!user}
        showLocation={showLocation}
        onOpen={openListing}
        onToggleFav={toggle}
      />
    ),
    [isFav, user, showLocation, openListing, toggle],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <FlatList
        testID="home-listings"
        data={listingsQ.data || []}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        numColumns={2}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        windowSize={7}
        columnWrapperStyle={{ gap: spacing.md, paddingHorizontal: spacing.lg }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100, gap: spacing.md }}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={listingsQ.isFetching} onRefresh={onRefresh} />}
        ListEmptyComponent={
          listingsQ.isLoading ? (
            <View style={{ padding: spacing.xl, alignItems: "center" }}><ActivityIndicator color={colors.brandPrimary} /></View>
          ) : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 48 }}>📭</Text>
              <Text style={styles.emptyTitle}>{t("no_listings")}</Text>
              <Text style={styles.emptyDesc}>{t("no_listings_desc")}</Text>
            </View>
          )
        }
      />
      <Pressable
        testID="home-fab-sell"
        onPress={() => router.push("/(tabs)/sell")}
        style={[styles.fab, { bottom: 80 + insets.bottom - 20 }]}
      >
        <MaterialDesignIcons name="plus" color={colors.onBrandPrimary} size={22} />
        <Text style={styles.fabText}>{t("post_ad")}</Text>
      </Pressable>
    </View>
  );
}


/** One listing tile. Memoised so changing a favourite - or typing in the search
 *  box - only re-renders the tile that actually changed. */
const ListingCard = React.memo(function ListingCard({
  item, fav, showHeart, showLocation, onOpen, onToggleFav,
}: {
  item: any; fav: boolean; showHeart: boolean; showLocation: boolean;
  onOpen: (id: string) => void; onToggleFav: (id: string) => void;
}) {
  const photo = item.photos?.[0];
  return (
    <Pressable
      testID={`listing-card-${item.listing_id}`}
      style={styles.card}
      onPress={() => onOpen(item.listing_id)}
    >
      <View>
        {photo ? (
          <Image
            source={{ uri: fileUrl(photo) }}
            style={styles.cardImg}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={120}
            recyclingKey={item.listing_id}
          />
        ) : (
          <View style={[styles.cardImg, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}>
            <Text style={{ fontSize: 44 }}>🚜</Text>
          </View>
        )}
        {showHeart && (
          <Pressable
            testID={`fav-${item.listing_id}`}
            onPress={(e) => { e.stopPropagation?.(); onToggleFav(item.listing_id); }}
            style={styles.heartBtn}
            hitSlop={8}
          >
            <MaterialDesignIcons name={fav ? "heart" : "heart-outline"} size={20} color={fav ? colors.error : "#FFF"} />
          </Pressable>
        )}
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardPrice} numberOfLines={1}>₹ {Number(item.price).toLocaleString("en-IN")}</Text>
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
        {showLocation && (
          <View style={styles.cardLoc}>
            <MaterialDesignIcons name="map-marker" size={12} color={colors.muted} />
            <Text style={styles.cardLocText} numberOfLines={1}>{item.village}, {item.district}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  notifBadge: { position: "absolute", top: -4, right: -6, backgroundColor: colors.error, borderRadius: radius.pill, minWidth: 18, height: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  notifBadgeText: { color: colors.onError, fontSize: 10, fontWeight: "800" },
  appName: { fontSize: 22, fontWeight: "800", color: colors.brandPrimary },
  sub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  searchWrap: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surfaceSecondary, marginHorizontal: spacing.lg, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, marginTop: spacing.sm },
  search: { flex: 1, paddingVertical: 12, marginLeft: 8, fontSize: 15, color: colors.onSurface },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.onSurface, paddingHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.sm },
  chipRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.sm },
  chip: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 40, borderRadius: radius.pill },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipEmoji: { fontSize: 16 },
  chipImg: { width: 20, height: 20, borderRadius: 4 },
  chipText: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  chipTextActive: { color: colors.onBrandPrimary },
  card: { flex: 1, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
  cardImg: { width: "100%", height: 130, backgroundColor: colors.surfaceTertiary },
  heartBtn: { position: "absolute", top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" },
  cardBody: { padding: spacing.md },
  cardPrice: { fontSize: 17, fontWeight: "800", color: colors.brandPrimary },
  cardTitle: { fontSize: 13, color: colors.onSurface, marginTop: 2, minHeight: 32 },
  cardLoc: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 4 },
  cardLocText: { fontSize: 11, color: colors.muted, flex: 1 },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.onSurface, marginTop: spacing.md },
  emptyDesc: { fontSize: 14, color: colors.muted, marginTop: spacing.xs },
  fab: { position: "absolute", right: spacing.lg, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.brandPrimary, paddingHorizontal: 20, height: 52, borderRadius: radius.pill, shadowColor: "#000", shadowOpacity: 0.2, shadowOffset: { width: 0, height: 4 }, shadowRadius: 8, elevation: 6 },
  fabText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
