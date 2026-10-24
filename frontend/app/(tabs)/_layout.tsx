import React from "react";
import { Tabs, Redirect } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { colors } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";

export default function TabsLayout() {
  const { t } = useLang();
  const { user, loading } = useAuth();

  const unreadQ = useQuery({
    queryKey: ["threads-unread"],
    queryFn: api.threadsUnread,
    enabled: !!user,
    refetchInterval: 15000,
  });
  const unread = unreadQ.data?.count ?? 0;

  // Not signed in — bounce to login (and keep them out of tabs via back button).
  if (!loading && !user) return <Redirect href="/phone-login" />;
  // Brand-new accounts must finish their profile before they can use the app.
  if (!loading && user && user.profile_completed === false) return <Redirect href="/complete-profile" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surfaceSecondary, borderTopColor: colors.border },
        tabBarItemStyle: { alignSelf: "center" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("home"),
          tabBarIcon: ({ color, size }) => <MaterialDesignIcons name="home-variant" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="sell"
        options={{
          title: t("sell"),
          tabBarIcon: ({ color, size }) => <MaterialDesignIcons name="plus-box" color={color} size={size + 2} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: t("messages"),
          tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.error, color: colors.onError, fontSize: 10 },
          tabBarIcon: ({ color, size }) => <MaterialDesignIcons name="chat" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: t("saved"),
          tabBarIcon: ({ color, size }) => <MaterialDesignIcons name="heart" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("profile"),
          tabBarIcon: ({ color, size }) => <MaterialDesignIcons name="account-circle" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
