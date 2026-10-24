import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Image, ActivityIndicator } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { useToast } from "@/src/toast";
import { useCameraCapture } from "@/src/components/camera-capture";
import { colors, spacing, radius } from "@/src/theme";

export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLang();

  const q = useQuery({ queryKey: ["listing", id], queryFn: () => api.getListing(String(id)), enabled: !!id });

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [negotiable, setNegotiable] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (q.data && !hydrated) {
      setTitle(q.data.title || "");
      setDescription(q.data.description || "");
      setPrice(String(q.data.price ?? ""));
      setNegotiable(q.data.negotiable !== false);
      setPhotos(q.data.photos || []);
      setHydrated(true);
    }
  }, [q.data, hydrated]);

  const camera = useCameraCapture((assets) => uploadAssets(assets));

  if (authLoading) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface }}><ActivityIndicator color={colors.brandPrimary} /></View>;
  }
  if (!user) { router.replace("/phone-login"); return null; }

  const uploadAssets = async (assets: ImagePicker.ImagePickerAsset[]) => {
    setUploading(true); setErr("");
    try {
      for (const a of assets) {
        const up = await api.uploadFile(a.uri, a.fileName || `photo-${Date.now()}.jpg`, a.mimeType || "image/jpeg");
        setPhotos((p) => [...p, up.path]);
      }
    } catch (e: any) { setErr(String(e.message)); }
    finally { setUploading(false); }
  };

  const pickPhotos = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setErr(t("permission_gallery")); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] as any, allowsMultipleSelection: true, quality: 0.7, selectionLimit: 10 });
    if (r.canceled) return;
    await uploadAssets(r.assets);
  };

  const removePhoto = (i: number) => setPhotos((p) => p.filter((_, idx) => idx !== i));

  const save = async () => {
    setErr("");
    if (!title.trim()) { setErr(t("fill_required")); return; }
    if (!price || Number.isNaN(Number(price))) { setErr(t("fill_required")); return; }
    if (photos.length < 4) { setErr(t("min_photos")); return; }
    setSaving(true);
    try {
      await api.updateListing(String(id), {
        title: title.trim(),
        description: description.trim(),
        price: Number(price),
        negotiable,
        photos,
      });
      qc.invalidateQueries({ queryKey: ["listing", id] });
      qc.invalidateQueries({ queryKey: ["my-listings"] });
      qc.invalidateQueries({ queryKey: ["listings"] });
      toast.show(t("ad_updated"), "success");
      router.back();
    } catch (e: any) { setErr(String(e.message)); }
    finally { setSaving(false); }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="edit-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>{t("edit_ad")}</Text>
        <View style={{ width: 24 }} />
      </View>

      {q.isLoading || !hydrated ? (
        <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{t("title_label")} *</Text>
          <TextInput testID="edit-title-input" style={styles.input} value={title} onChangeText={setTitle} placeholderTextColor={colors.muted} />

          <Text style={styles.label}>{t("description")}</Text>
          <TextInput
            testID="edit-description-input"
            style={[styles.input, { height: 96, textAlignVertical: "top" }]}
            value={description}
            onChangeText={setDescription}
            placeholder={t("description_hint")}
            placeholderTextColor={colors.muted}
            multiline
          />

          <Text style={styles.label}>{t("price")} *</Text>
          <TextInput testID="edit-price-input" style={styles.input} keyboardType="numeric" value={price} onChangeText={setPrice} placeholderTextColor={colors.muted} />

          <Pressable testID="edit-negotiable-toggle" onPress={() => setNegotiable(!negotiable)} style={styles.toggle}>
            <MaterialDesignIcons name={negotiable ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color={colors.brandPrimary} />
            <Text style={styles.toggleText}>{t("negotiable")}</Text>
          </Pressable>

          <Text style={[styles.label, { marginTop: spacing.lg }]}>{t("photos_video")}</Text>
          {uploading ? (
            <View style={styles.upload}><ActivityIndicator color={colors.brandPrimary} /></View>
          ) : (
            <View style={styles.uploadRow}>
              <Pressable testID="edit-take-photo" style={[styles.upload, styles.uploadHalf]} onPress={camera.takePhoto}>
                <MaterialDesignIcons name="camera" size={30} color={colors.brandPrimary} />
                <Text style={styles.uploadText}>{t("take_photo")}</Text>
              </Pressable>
              <Pressable testID="edit-pick-photos" style={[styles.upload, styles.uploadHalf]} onPress={pickPhotos}>
                <MaterialDesignIcons name="image-multiple" size={30} color={colors.brandPrimary} />
                <Text style={styles.uploadText}>{t("from_gallery")}</Text>
              </Pressable>
            </View>
          )}
          {camera.sheet}
          <View style={styles.photoGrid}>
            {photos.map((p, i) => (
              <View key={p} style={styles.photoBox}>
                <Image source={{ uri: fileUrl(p) }} style={styles.photo} />
                <Pressable testID={`edit-remove-photo-${i}`} onPress={() => removePhoto(i)} style={styles.photoDel}>
                  <MaterialDesignIcons name="close" size={16} color="#FFF" />
                </Pressable>
              </View>
            ))}
          </View>

          {err ? <Text testID="edit-error" style={styles.err}>{err}</Text> : null}
        </ScrollView>
      )}

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Pressable testID="save-listing-btn" style={styles.btn} onPress={save} disabled={saving}>
          {saving ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("save_changes")}</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs, marginTop: spacing.md },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, fontSize: 15, color: colors.onSurface },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: spacing.md },
  toggleText: { fontSize: 14, color: colors.onSurface, fontWeight: "600" },
  upload: { backgroundColor: colors.brandTertiary, borderStyle: "dashed", borderWidth: 2, borderColor: colors.brandPrimary, borderRadius: radius.md, padding: spacing.xl, alignItems: "center", marginBottom: spacing.md },
  uploadText: { color: colors.brandPrimary, fontWeight: "700", marginTop: 8 },
  uploadRow: { flexDirection: "row", gap: spacing.sm },
  uploadHalf: { flex: 1, paddingHorizontal: spacing.sm },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photoBox: { width: 100, height: 100, borderRadius: radius.sm, overflow: "hidden", position: "relative" },
  photo: { width: "100%", height: "100%" },
  photoDel: { position: "absolute", top: 4, right: 4, backgroundColor: "rgba(0,0,0,0.6)", width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  err: { color: colors.error, textAlign: "center", marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.divider },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 15, borderRadius: radius.lg, alignItems: "center" },
  btnText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
});
