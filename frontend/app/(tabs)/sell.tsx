import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, Image, ActivityIndicator } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { Picker } from "@react-native-picker/picker";
import { useRouter } from "expo-router";
import { api, fileUrl } from "@/src/api";
import { useLang } from "@/src/i18n";
import { useAuth } from "@/src/auth-context";
import { getSchema, optionLabel } from "@/src/schemas";
import { useToast } from "@/src/toast";
import { useCameraCapture } from "@/src/components/camera-capture";
import { colors, spacing, radius } from "@/src/theme";

type Step = "category" | "form" | "photos" | "price";
const MIN_PHOTOS = 4;

export default function SellScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, lang } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const catsQ = useQuery({ queryKey: ["categories"], queryFn: api.categories });

  const [step, setStep] = useState<Step>("category");
  const [cat, setCat] = useState<any>(null);
  const [details, setDetails] = useState<Record<string, any>>({});
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [price, setPrice] = useState("");
  const [negotiable, setNegotiable] = useState(true);
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [village, setVillage] = useState("");
  const [sellerName, setSellerName] = useState(user?.name || "");
  const [sellerMobile, setSellerMobile] = useState(user?.mobile || "");
  const [sellerType, setSellerType] = useState("Farmer");
  const [whatsapp, setWhatsapp] = useState(true);
  const [err, setErr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const camera = useCameraCapture((assets) => uploadAssets(assets));

  if (!user) {
    return (
      <View style={[styles.c, { paddingTop: insets.top + spacing.xl, alignItems: "center" }]}>
        <Text style={styles.hint}>{t("please_login_post")}</Text>
        <Pressable testID="sell-goto-login" style={styles.btn} onPress={() => router.push("/login")}>
          <Text style={styles.btnText}>{t("login")}</Text>
        </Pressable>
      </View>
    );
  }

  const reset = () => {
    setStep("category"); setCat(null); setDetails({}); setPhotos([]); setPrice("");
    setState(""); setDistrict(""); setVillage(""); setErr("");
  };

  const uploadAssets = async (assets: ImagePicker.ImagePickerAsset[]) => {
    setUploading(true); setErr("");
    try {
      for (const a of assets) {
        const name = a.fileName || `photo-${Date.now()}.jpg`;
        const type = a.mimeType || "image/jpeg";
        const up = await api.uploadFile(a.uri, name, type);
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

  const submit = async () => {
    setErr("");
    if (photos.length < MIN_PHOTOS) { setErr(t("min_photos")); setStep("photos"); return; }
    if (!price || !district || !village || !sellerName || !sellerMobile) { setErr(t("fill_required")); return; }
    setSubmitting(true);
    try {
      const title = `${details.brand || details.trolley_type || cat.label_en} ${details.model || ""} ${details.hp ? details.hp + "HP" : ""}`.trim();
      await api.createListing({
        category_key: cat.key,
        title,
        details,
        photos,
        price: Number(price),
        negotiable,
        state, district, village,
        seller_name: sellerName,
        seller_mobile: sellerMobile,
        seller_type: sellerType,
        whatsapp,
      });
      reset();
      toast.show(t("ad_posted_success"), "success");
      router.replace("/my-ads");
    } catch (e: any) { setErr(String(e.message)); }
    finally { setSubmitting(false); }
  };

  // Category selection
  if (step === "category") {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface }}>
        <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
          <Text style={styles.title}>{t("what_sell")}</Text>
          <Text style={styles.subtle}>{t("select_category_sub")}</Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 120 }}>
          <View style={styles.catGrid}>
            {catsQ.data?.map((c: any) => (
              <Pressable
                key={c.key}
                testID={`cat-${c.key}`}
                onPress={() => { setCat(c); setStep("form"); }}
                style={styles.catCard}
              >
                {c.image ? (
                  <Image source={{ uri: fileUrl(c.image) }} style={styles.catImg} />
                ) : (
                  <Text style={styles.catEmoji}>{c.emoji}</Text>
                )}
                <Text style={styles.catLabel}>{lang === "hi" ? c.label_hi : c.label_en}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  const sections = cat ? getSchema(cat.schema_type) : [];

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="form-back" onPress={() => step === "form" ? reset() : setStep(step === "photos" ? "form" : "photos")}>
          <Text style={{ color: colors.brandPrimary, fontSize: 16 }}>← {t("back")}</Text>
        </Pressable>
        <Text style={styles.title}>{cat?.emoji} {lang === "hi" ? cat?.label_hi : cat?.label_en}</Text>
        <Text style={styles.subtle}>{t("step")} {step === "form" ? 1 : step === "photos" ? 2 : 3} {t("of")} 3</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 100 }} keyboardShouldPersistTaps="handled">
        {step === "form" && sections.map((sec, si) => (
          <View key={si} style={styles.sec}>
            <Text style={styles.secTitle}>{lang === "hi" ? sec.title_hi : sec.title_en}</Text>
            {sec.fields.map((f) => (
              <View key={f.key} style={{ marginBottom: spacing.md }}>
                <Text style={styles.label}>{lang === "hi" ? f.label_hi : f.label_en}{f.required ? " *" : ""}</Text>
                {f.type === "picker" ? (
                  <View style={styles.pickerWrap}>
                    <Picker
                      testID={`field-${f.key}`}
                      selectedValue={details[f.key] || ""}
                      onValueChange={(v) => setDetails({ ...details, [f.key]: v })}
                      style={styles.picker}
                    >
                      <Picker.Item label={t("select_option")} value="" />
                      {f.options?.map((o) => <Picker.Item key={o} label={optionLabel(o, lang)} value={o} />)}
                    </Picker>
                  </View>
                ) : (
                  <TextInput
                    testID={`field-${f.key}`}
                    style={styles.input}
                    value={String(details[f.key] ?? "")}
                    onChangeText={(v) => setDetails({ ...details, [f.key]: v })}
                    keyboardType={f.type === "number" ? "numeric" : "default"}
                    placeholder=""
                    placeholderTextColor={colors.muted}
                  />
                )}
              </View>
            ))}
          </View>
        ))}

        {step === "photos" && (
          <View style={styles.sec}>
            <Text style={styles.secTitle}>{t("photos_video")}</Text>
            <Text style={styles.hint}>{t("photos_hint")}</Text>
            {uploading ? (
              <View style={styles.upload}><ActivityIndicator color={colors.brandPrimary} /></View>
            ) : (
              <View style={styles.uploadRow}>
                <Pressable testID="take-photo-btn" style={[styles.upload, styles.uploadHalf]} onPress={camera.takePhoto}>
                  <MaterialDesignIcons name="camera" size={34} color={colors.brandPrimary} />
                  <Text style={styles.uploadText}>{t("take_photo")}</Text>
                </Pressable>
                <Pressable testID="pick-photos-btn" style={[styles.upload, styles.uploadHalf]} onPress={pickPhotos}>
                  <MaterialDesignIcons name="image-multiple" size={34} color={colors.brandPrimary} />
                  <Text style={styles.uploadText}>{t("from_gallery")}</Text>
                </Pressable>
              </View>
            )}
            {camera.sheet}
            <Text testID="photos-count" style={[styles.hint, { color: photos.length >= MIN_PHOTOS ? colors.brandPrimary : colors.error, fontWeight: "700" }]}>
              {photos.length} {t("photos_count")}
            </Text>
            <View style={styles.photoGrid}>
              {photos.map((p, i) => (
                <View key={p} style={styles.photoBox}>
                  <Image source={{ uri: fileUrl(p) }} style={styles.photo} />
                  <Pressable testID={`remove-photo-${i}`} onPress={() => removePhoto(i)} style={styles.photoDel}>
                    <MaterialDesignIcons name="close" size={16} color="#FFF" />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}

        {step === "price" && (
          <View style={styles.sec}>
            <Text style={styles.secTitle}>{t("price_location")}</Text>
            <Text style={styles.label}>{t("price")} *</Text>
            <TextInput testID="price-input" style={styles.input} keyboardType="numeric" value={price} onChangeText={setPrice} placeholder="500000" placeholderTextColor={colors.muted} />
            <Pressable testID="negotiable-toggle" onPress={() => setNegotiable(!negotiable)} style={styles.toggle}>
              <MaterialDesignIcons name={negotiable ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color={colors.brandPrimary} />
              <Text style={styles.toggleText}>{t("negotiable")}</Text>
            </Pressable>
            <Text style={styles.label}>{t("state")}</Text>
            <TextInput testID="state-input" style={styles.input} value={state} onChangeText={setState} />
            <Text style={styles.label}>{t("district")} *</Text>
            <TextInput testID="district-input" style={styles.input} value={district} onChangeText={setDistrict} />
            <Text style={styles.label}>{t("village")} *</Text>
            <TextInput testID="village-input" style={styles.input} value={village} onChangeText={setVillage} />

            <Text style={[styles.secTitle, { marginTop: spacing.xl }]}>{t("seller_details")}</Text>
            <Text style={styles.label}>{t("seller_name")} *</Text>
            <TextInput testID="seller-name-input" style={styles.input} value={sellerName} onChangeText={setSellerName} />
            <Text style={styles.label}>{t("mobile")} *</Text>
            <TextInput testID="seller-mobile-input" style={styles.input} keyboardType="phone-pad" value={sellerMobile} onChangeText={setSellerMobile} />
            <Text style={styles.label}>{t("seller_type")}</Text>
            <View style={styles.pickerWrap}>
              <Picker testID="seller-type-picker" selectedValue={sellerType} onValueChange={setSellerType} style={styles.picker}>
                <Picker.Item label={t("farmer")} value="Farmer" />
                <Picker.Item label={t("dealer")} value="Dealer" />
                <Picker.Item label={t("other")} value="Other" />
              </Picker>
            </View>
            <Pressable testID="whatsapp-toggle" onPress={() => setWhatsapp(!whatsapp)} style={styles.toggle}>
              <MaterialDesignIcons name={whatsapp ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color={colors.brandPrimary} />
              <Text style={styles.toggleText}>{t("whatsapp_available")}</Text>
            </Pressable>
          </View>
        )}
        {err ? <Text testID="sell-error" style={styles.err}>{err}</Text> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        {step === "form" && (
          <Pressable
            testID="next-to-photos"
            style={styles.btn}
            onPress={() => {
              const missing = sections.some((s) => s.fields.some((f) => f.required && !String(details[f.key] ?? "").trim()));
              if (missing) { setErr(t("fill_required")); return; }
              setErr(""); setStep("photos");
            }}
          >
            <Text style={styles.btnText}>{t("next")}</Text>
          </Pressable>
        )}
        {step === "photos" && (
          <Pressable
            testID="next-to-price"
            style={[styles.btn, photos.length < MIN_PHOTOS && { opacity: 0.5 }]}
            onPress={() => {
              if (photos.length < MIN_PHOTOS) { setErr(t("min_photos")); return; }
              setErr(""); setStep("price");
            }}
          >
            <Text style={styles.btnText}>{t("next")}</Text>
          </Pressable>
        )}
        {step === "price" && (
          <Pressable testID="submit-listing" style={styles.btn} onPress={submit} disabled={submitting}>
            {submitting ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.btnText}>{t("submit")}</Text>}
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 22, fontWeight: "800", color: colors.onSurface, marginTop: spacing.xs },
  subtle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, justifyContent: "space-between" },
  catCard: { width: "31%", aspectRatio: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, alignItems: "center", justifyContent: "center", padding: spacing.sm },
  catEmoji: { fontSize: 36 },
  catImg: { width: 52, height: 52, borderRadius: radius.sm },
  catLabel: { fontSize: 12, fontWeight: "600", color: colors.onSurface, textAlign: "center", marginTop: 6 },
  sec: { marginBottom: spacing.xl },
  secTitle: { fontSize: 18, fontWeight: "800", color: colors.onSurface, marginBottom: spacing.md },
  label: { fontSize: 13, fontWeight: "600", color: colors.onSurfaceTertiary, marginBottom: spacing.xs },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, fontSize: 15, color: colors.onSurface },
  pickerWrap: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  picker: { color: colors.onSurface },
  upload: { backgroundColor: colors.brandTertiary, borderStyle: "dashed", borderWidth: 2, borderColor: colors.brandPrimary, borderRadius: radius.md, padding: spacing.xl, alignItems: "center", marginBottom: spacing.md },
  uploadText: { color: colors.brandPrimary, fontWeight: "700", marginTop: 8 },
  uploadRow: { flexDirection: "row", gap: spacing.sm },
  uploadHalf: { flex: 1, paddingHorizontal: spacing.sm },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photoBox: { width: 100, height: 100, borderRadius: radius.sm, overflow: "hidden", position: "relative" },
  photo: { width: "100%", height: "100%" },
  photoDel: { position: "absolute", top: 4, right: 4, backgroundColor: "rgba(0,0,0,0.6)", width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: spacing.sm },
  toggleText: { fontSize: 14, color: colors.onSurface, fontWeight: "600" },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.divider },
  btn: { backgroundColor: colors.brandPrimary, paddingVertical: 15, borderRadius: radius.lg, alignItems: "center" },
  btnText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  err: { color: colors.error, textAlign: "center", marginTop: spacing.sm },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.md },
});
