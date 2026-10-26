import React from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { useToast } from "@/src/toast";
import { useConfirm } from "@/src/confirm";
import { colors, spacing, radius } from "@/src/theme";

export default function MyAdsPage() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLang();
  const toast = useToast();
  const { confirm } = useConfirm();

  const q = useQuery({
    queryKey: ["my-listings"],
    queryFn: api.myListings,
    enabled: !!user,
  });

  if (authLoading) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface }}><ActivityIndicator color={colors.brandPrimary} /></View>;
  }
  if (!user) {
    router.replace("/phone-login");
    return null;
  }

  const onDelete = async (id: string, title: string) => {
    const ok = await confirm({
      title: t("confirm_delete"),
      message: title,
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteListing(id);
      await qc.invalidateQueries({ queryKey: ["my-listings"] });
      qc.invalidateQueries({ queryKey: ["listings"] });
      toast.show(t("listing_deleted"), "success");
    } catch (e: any) {
      toast.show(String(e?.message || t("delete_failed")), "error");
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="myads-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>{t("my_listings")}</Text>
        <View style={{ width: 24 }} />
      </View>
      <FlatList
        testID="my-listings"
        data={q.data || []}
        keyExtractor={(i) => i.listing_id}
        initialNumToRender={6}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        windowSize={7}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }}
        refreshing={q.isFetching}
        onRefresh={q.refetch}
        ListEmptyComponent={
          q.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : (
            <View style={styles.empty}>
              <Text style={{ fontSize: 48 }}>📝</Text>
              <Text style={styles.emptyTitle}>{t("no_listings")}</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            testID={`my-listing-${item.listing_id}`}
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
              <Text style={styles.loc}>{item.village}, {item.district}</Text>
            </View>
            <Pressable testID={`edit-${item.listing_id}`} onPress={(e) => { (e as any).stopPropagation?.(); router.push({ pathname: "/edit-listing/[id]", params: { id: item.listing_id } }); }} style={styles.editBtn} hitSlop={8}>
              <MaterialDesignIcons name="pencil" size={20} color={colors.brandPrimary} />
            </Pressable>
            <Pressable testID={`delete-${item.listing_id}`} onPress={(e) => { (e as any).stopPropagation?.(); onDelete(item.listing_id, item.title); }} style={styles.delBtn} hitSlop={8}>
              <MaterialDesignIcons name="trash-can-outline" size={20} color={colors.error} />
            </Pressable>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  card: { flexDirection: "row", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  img: { width: 100, height: 100 },
  price: { fontSize: 16, fontWeight: "800", color: colors.brandPrimary },
  cardTitle: { fontSize: 14, color: colors.onSurface, marginTop: 2 },
  loc: { fontSize: 12, color: colors.muted, marginTop: 4 },
  delBtn: { padding: spacing.md, alignItems: "center", justifyContent: "center" },
  editBtn: { padding: spacing.md, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: spacing.xxxl },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.onSurface, marginTop: spacing.md },
});
