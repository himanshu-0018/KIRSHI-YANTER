import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, ActivityIndicator, Image, Linking } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import dayjs from "dayjs";
import { api, fileUrl } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { useLang } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme";

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLang();
  const listRef = useRef<FlatList>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const threadQ = useQuery({ queryKey: ["thread", id], queryFn: () => api.getThread(String(id)), enabled: !!id && !!user });
  const msgsQ = useQuery({
    queryKey: ["thread-messages", id],
    queryFn: () => api.threadMessages(String(id)),
    enabled: !!id && !!user,
    refetchInterval: 4000,
  });

  // Mark read on open & when new messages arrive
  useEffect(() => {
    if (!id || !user) return;
    api.readThread(String(id)).then(() => {
      qc.invalidateQueries({ queryKey: ["threads-unread"] });
      qc.invalidateQueries({ queryKey: ["threads"] });
    }).catch(() => {});
  }, [id, user, msgsQ.data?.length, qc]);

  // Auto-scroll to end on new messages
  useEffect(() => {
    if (msgsQ.data?.length) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [msgsQ.data?.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || !id) return;
    setSending(true);
    setText("");
    try {
      await api.sendMessage(String(id), body);
      qc.invalidateQueries({ queryKey: ["thread-messages", id] });
      qc.invalidateQueries({ queryKey: ["threads"] });
    } catch (e) {
      setText(body); // restore
    } finally { setSending(false); }
  };

  if (authLoading) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface }}><ActivityIndicator color={colors.brandPrimary} /></View>;
  }
  if (!user) { router.replace("/login"); return null; }

  const t_ = threadQ.data;
  const canCall = t_?.role === "seller" && t_?.buyer_mobile;

  const callOther = () => {
    if (!canCall) return;
    Linking.openURL(`tel:${t_.buyer_mobile}`);
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={0}
      style={{ flex: 1, backgroundColor: colors.surface }}
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="chat-back" onPress={() => router.back()}>
          <MaterialDesignIcons name="arrow-left" size={24} color={colors.onSurface} />
        </Pressable>
        <Pressable
          testID="chat-listing-link"
          style={styles.headerBody}
          onPress={() => t_?.listing_id && router.push({ pathname: "/listing/[id]", params: { id: t_.listing_id } })}
        >
          {t_?.listing_photo ? (
            <Image source={{ uri: fileUrl(t_.listing_photo) }} style={styles.headerThumb} />
          ) : (
            <View style={[styles.headerThumb, { alignItems: "center", justifyContent: "center", backgroundColor: colors.brandTertiary }]}><Text>🚜</Text></View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.headerName} numberOfLines={1}>{t_?.other_name || t("chat")}</Text>
            <Text style={styles.headerListing} numberOfLines={1}>
              {t_?.listing_title ? `${t_.listing_title}` : ""}
              {t_?.listing_price ? ` · ₹${Number(t_.listing_price).toLocaleString("en-IN")}` : ""}
            </Text>
          </View>
        </Pressable>
        {canCall && (
          <Pressable testID="chat-call-btn" onPress={callOther} style={styles.iconBtn}>
            <MaterialDesignIcons name="phone" size={22} color={colors.brandPrimary} />
          </Pressable>
        )}
      </View>

      <FlatList
        ref={listRef}
        testID="messages-list"
        data={msgsQ.data || []}
        keyExtractor={(m) => m.msg_id}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.sm, gap: 4 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={
          msgsQ.isLoading ? (
            <View style={{ padding: spacing.xl }}><ActivityIndicator color={colors.brandPrimary} /></View>
          ) : (
            <View style={styles.emptyChat}>
              <Text style={{ fontSize: 36 }}>👋</Text>
              <Text style={styles.emptyText}>{t("say_hello")}</Text>
            </View>
          )
        }
        renderItem={({ item, index }) => {
          const mine = item.sender_id === user.user_id;
          const prev = (msgsQ.data || [])[index - 1];
          const showDay = !prev || !dayjs(prev.created_at).isSame(item.created_at, "day");
          return (
            <View>
              {showDay && (
                <View style={styles.dayWrap}>
                  <Text style={styles.dayText}>{dayjs(item.created_at).format("DD MMM YYYY")}</Text>
                </View>
              )}
              <View style={[styles.bubbleWrap, mine ? styles.right : styles.left]}>
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={[styles.msgText, mine ? styles.msgMine : styles.msgTheirs]}>{item.text}</Text>
                  <Text style={[styles.msgTime, mine ? { color: "rgba(255,255,255,0.75)" } : { color: colors.muted }]}>
                    {dayjs(item.created_at).format("HH:mm")}
                  </Text>
                </View>
              </View>
            </View>
          );
        }}
      />

      <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        <TextInput
          testID="chat-input"
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={t("type_message")}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={2000}
          onSubmitEditing={send}
          blurOnSubmit={false}
          onFocus={() => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 250)}
        />
        <Pressable testID="chat-send-btn" onPress={send} style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.4 }]} disabled={!text.trim() || sending}>
          {sending ? <ActivityIndicator color="#FFF" /> : <MaterialDesignIcons name="send" size={22} color={colors.onBrandPrimary} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider },
  headerBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  headerThumb: { width: 40, height: 40, borderRadius: radius.sm },
  headerName: { fontSize: 15, fontWeight: "800", color: colors.onSurface },
  headerListing: { fontSize: 12, color: colors.muted, marginTop: 1 },
  iconBtn: { padding: 6 },
  dayWrap: { alignItems: "center", marginVertical: spacing.sm },
  dayText: { fontSize: 11, fontWeight: "700", color: colors.muted, backgroundColor: colors.surfaceTertiary, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  bubbleWrap: { flexDirection: "row", marginVertical: 2 },
  left: { justifyContent: "flex-start" },
  right: { justifyContent: "flex-end" },
  bubble: { maxWidth: "80%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  bubbleMine: { backgroundColor: colors.brandPrimary, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  msgText: { fontSize: 15, lineHeight: 20 },
  msgMine: { color: colors.onBrandPrimary },
  msgTheirs: { color: colors.onSurface },
  msgTime: { fontSize: 10, marginTop: 4, alignSelf: "flex-end" },
  emptyChat: { alignItems: "center", padding: spacing.xxxl },
  emptyText: { fontSize: 14, color: colors.muted, marginTop: spacing.sm },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surfaceSecondary },
  input: { flex: 1, maxHeight: 120, minHeight: 40, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: colors.onSurface },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
});
