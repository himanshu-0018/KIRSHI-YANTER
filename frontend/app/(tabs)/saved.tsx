import React from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { useFavorites } from "@/src/favorites-context";
import { colors, spacing, radius } from "@/src/theme";

export default function SavedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t } = useLang();
  const { toggle, isFav } = useFavorites();

  const q = useQuery({
    queryKey: ["favorites"],
    queryFn: api.favorites,
    enabled: !!user,
  });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const showLocation = settingsQ.data?.show_location !== false;

  useFocusEffect(
    React.useCallback(() => {
      if (user) qc.invalidateQueries({ queryKey: ["favorites"] });
    }, [qc, user]),
  );

  if (!user) {
    return (
      <View style={[styles.c, { paddingTop: insets.top + spacing.xl, alignItems: "center" }]}>
        <Text style={styles.hint}>{t("login_to_saved")}</Text>
        <Pressable testID="saved-goto-login" style={styles.btn} onPress={() => router.push("/phone-login")}>
          <Text style={styles.btnText}>{t("login")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={styles.title}>{t("saved")}</Text>
      </View>
      <FlatList
        testID="saved-list"
        data={q.data || []}
        keyExtractor={(i) => i.listing_id}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        windowSize={7}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 100, gap: spacing.md }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={
          q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 48 }}>💚</Text>
              <Text style={styles.emptyTitle}>{t("saved_empty")}</Text>
              <Text style={styles.emptyDesc}>{t("tap_heart")}</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            testID={`saved-${item.listing_id}`}
            style={styles.card}
            onPress={() => router.push({ pathname: "/listing/[id]", params: { id: item.listing_id } })}
          >
            {item.photos?.[0] ? (
              <Image source={{ uri: fileUrl(item.photos[0]) }} style={styles.img}  contentFit="cover" cachePolicy="memory-disk" transition={100}
              />
            ) : (
              <View style={[styles.img, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}>
                <Text style={{ fontSize: 32 }}>🚜</Text>
              </View>
            )}
            <View style={{ flex: 1, padding: spacing.md }}>
              <Text style={styles.price}>₹ {Number(item.price).toLocaleString("en-IN")}</Text>
              <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
              {showLocation && <Text style={styles.loc}>{item.village}, {item.district}</Text>}
            </View>
            <Pressable
              testID={`unfav-${item.listing_id}`}
              onPress={() => { toggle(item.listing_id); setTimeout(() => q.refetch(), 300); }}
              style={styles.heartBtn}
            >
              <MaterialDesignIcons name="heart" size={22} color={colors.error} />
            </Pressable>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface },
  title: { fontSize: 24, fontWeight: "800", color: colors.onSurface },
  card: { flexDirection: "row", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  img: { width: 100, height: 100 },
  price: { fontSize: 16, fontWeight: "800", color: colors.brandPrimary },
  cardTitle: { fontSize: 14, color: colors.onSurface, marginTop: 2 },
  loc: { fontSize: 12, color: colors.muted, marginTop: 4 },
  heartBtn: { padding: spacing.md, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.onSurface, marginTop: spacing.md, textAlign: "center" },
  emptyDesc: { fontSize: 14, color: colors.muted, marginTop: spacing.xs, textAlign: "center" },
  hint: { fontSize: 15, color: colors.muted, marginBottom: spacing.md },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 14, paddingHorizontal: 32, borderRadius: radius.lg },
  btnText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 15 },
});
