import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { useLang } from "@/src/i18n";
import { colors, radius, spacing } from "@/src/theme";

export type ReportReason = "spam" | "prohibited" | "other";

/** Bottom sheet with the reasons, used from the listing page.
 *  (A modal instead of Alert because Android only renders three Alert buttons.) */
export function ReportSheet({
  visible, onClose, onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (reason: ReportReason) => void;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useLang();

  const options: { key: ReportReason; label: string; icon: string }[] = [
    { key: "spam", label: t("report_reason_spam"), icon: "alert-octagon-outline" },
    { key: "prohibited", label: t("report_reason_prohibited"), icon: "cancel" },
    { key: "other", label: t("report_reason_other"), icon: "dots-horizontal" },
  ];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}
          onPress={() => {}}
        >
          <View style={styles.grabber} />
          <Text style={styles.title}>{t("report_listing_title")}</Text>
          {options.map((o) => (
            <Pressable
              key={o.key}
              testID={`report-${o.key}`}
              style={styles.option}
              onPress={() => onSubmit(o.key)}
            >
              <MaterialDesignIcons name={o.icon as any} size={22} color={colors.error} />
              <Text style={styles.optionText}>{o.label}</Text>
            </Pressable>
          ))}
          <Pressable testID="report-cancel" style={styles.cancel} onPress={onClose}>
            <Text style={styles.cancelText}>{t("cancel")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm,
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginBottom: spacing.md },
  title: { fontSize: 17, fontWeight: "800", color: colors.onSurface, marginBottom: spacing.sm },
  option: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  optionText: { fontSize: 15, color: colors.onSurface },
  cancel: { marginTop: spacing.sm, paddingVertical: spacing.md, alignItems: "center" },
  cancelText: { fontSize: 15, fontWeight: "700", color: colors.muted },
});
