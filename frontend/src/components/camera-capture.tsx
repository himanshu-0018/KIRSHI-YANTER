import React, { useState } from "react";
import { Modal, View, Text, Pressable, StyleSheet, Linking } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

type SheetMode = null | "explain" | "settings";

// Camera capture with a contextual permission flow:
// explain → request → (denied & can ask again → explain once more) → Open Settings.
export function useCameraCapture(onAssets: (assets: ImagePicker.ImagePickerAsset[]) => void) {
  const { t } = useLang();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<SheetMode>(null);

  const launch = async () => {
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"] as any, quality: 0.7 });
    if (!r.canceled && r.assets?.length) onAssets(r.assets);
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.getCameraPermissionsAsync();
    if (perm.granted) { await launch(); return; }
    setMode(perm.canAskAgain ? "explain" : "settings");
  };

  const allow = async () => {
    const res = await ImagePicker.requestCameraPermissionsAsync();
    if (res.granted) { setMode(null); await launch(); return; }
    setMode(res.canAskAgain ? "explain" : "settings");
  };

  const sheet = (
    <Modal visible={mode !== null} transparent animationType="slide" onRequestClose={() => setMode(null)}>
      <Pressable style={styles.backdrop} onPress={() => setMode(null)} testID="camera-perm-backdrop" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID="camera-perm-sheet">
        <View style={styles.iconWrap}>
          <MaterialDesignIcons name="camera" size={30} color={colors.brandPrimary} />
        </View>
        <Text style={styles.title}>{t("camera_perm_title")}</Text>
        <Text style={styles.body}>{mode === "settings" ? t("camera_perm_settings") : t("camera_perm_body")}</Text>
        {mode === "settings" ? (
          <Pressable testID="camera-open-settings" style={styles.btn} onPress={() => { setMode(null); Linking.openSettings(); }}>
            <Text style={styles.btnText}>{t("open_settings")}</Text>
          </Pressable>
        ) : (
          <Pressable testID="camera-allow-btn" style={styles.btn} onPress={allow}>
            <Text style={styles.btnText}>{t("allow_camera")}</Text>
          </Pressable>
        )}
        <Pressable testID="camera-perm-cancel" style={styles.cancel} onPress={() => setMode(null)}>
          <Text style={styles.cancelText}>{t("not_now")}</Text>
        </Pressable>
      </View>
    </Modal>
  );

  return { takePhoto, sheet };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, alignItems: "center" },
  iconWrap: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  title: { fontSize: 18, fontWeight: "800", color: colors.onSurface, textAlign: "center" },
  body: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.sm, marginBottom: spacing.lg },
  btn: { alignSelf: "stretch", backgroundColor: colors.brandPrimary, paddingVertical: 15, borderRadius: radius.lg, alignItems: "center" },
  btnText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  cancel: { paddingVertical: spacing.md, minHeight: 44, justifyContent: "center" },
  cancelText: { color: colors.muted, fontWeight: "700" },
});
