import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { colors, radius, spacing } from "./theme";

type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  icon?: string;
};

const ConfirmCtx = createContext<{ confirm: (opts: ConfirmOptions) => Promise<boolean> }>({
  confirm: async () => false,
});

export const useConfirm = () => useContext(ConfirmCtx);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const insets = useSafeAreaInsets();
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback((o: ConfirmOptions) => {
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (val: boolean) => {
    resolver.current?.(val);
    resolver.current = null;
    setOpts(null);
  };

  const destructive = opts?.destructive;

  const value = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmCtx.Provider value={value}>
      {children}
      <Modal visible={!!opts} transparent animationType="fade" onRequestClose={() => close(false)}>
        <Pressable testID="confirm-backdrop" style={styles.backdrop} onPress={() => close(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]} onPress={() => {}}>
            <View style={styles.grabber} />
            <View style={[styles.iconWrap, { backgroundColor: destructive ? "#FBE8E4" : colors.brandTertiary }]}>
              <MaterialDesignIcons
                name={(opts?.icon as any) || (destructive ? "trash-can-outline" : "help-circle-outline")}
                size={28}
                color={destructive ? colors.error : colors.brandPrimary}
              />
            </View>
            <Text style={styles.title} testID="confirm-title">{opts?.title}</Text>
            {opts?.message ? <Text style={styles.message}>{opts.message}</Text> : null}
            <Pressable
              testID="confirm-accept-btn"
              style={[styles.confirmBtn, { backgroundColor: destructive ? colors.error : colors.brandPrimary }]}
              onPress={() => close(true)}
            >
              <Text style={styles.confirmText}>{opts?.confirmLabel || "Confirm"}</Text>
            </Pressable>
            <Pressable testID="confirm-cancel-btn" style={styles.cancelBtn} onPress={() => close(false)}>
              <Text style={styles.cancelText}>{opts?.cancelLabel || "Cancel"}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </ConfirmCtx.Provider>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    alignItems: "center",
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginBottom: spacing.lg },
  iconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  title: { fontSize: 18, fontWeight: "800", color: colors.onSurface, textAlign: "center" },
  message: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.sm, lineHeight: 20 },
  confirmBtn: { alignSelf: "stretch", paddingVertical: 15, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.xl },
  confirmText: { color: "#FFFFFF", fontWeight: "800", fontSize: 16 },
  cancelBtn: { alignSelf: "stretch", paddingVertical: 14, borderRadius: radius.lg, alignItems: "center", marginTop: spacing.sm },
  cancelText: { color: colors.muted, fontWeight: "700", fontSize: 15 },
});
