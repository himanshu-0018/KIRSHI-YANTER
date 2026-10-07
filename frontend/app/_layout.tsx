import { QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { Linking, LogBox, Platform } from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { queryClient } from "@/src/query-client";
import { LangProvider } from "@/src/i18n";
import { AuthProvider } from "@/src/auth-context";
import { FavoritesProvider } from "@/src/favorites-context";
import { ToastProvider } from "@/src/toast";
import { ConfirmProvider } from "@/src/confirm";
import { PushRegistrar } from "@/src/push";
import { NotificationWatcher } from "@/src/notification-watcher";

LogBox.ignoreAllLogs(true);

// --- Push notifications: foreground handler (module scope, before any component) ---
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

// --- Android notification channel (module scope) ---
if (Platform.OS === "android") {
  Notifications.setNotificationChannelAsync("default", {
    name: "Default",
    importance: Notifications.AndroidImportance.MAX,
    sound: "default",
  });
}

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === "web") return;

    const openUrl = (url?: string) => {
      if (!url) return;
      if (String(url).startsWith("http")) Linking.openURL(url);
      else router.push(url as any);
    };

    // Warm tap — user taps a notification while the app is open
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = (response.notification.request.content.data || {}) as any;
      openUrl(data.deeplink || data.action_url);
    });

    // Cold-start tap — app was killed when the notification was tapped
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const data = (response.notification.request.content.data || {}) as any;
      openUrl(data.deeplink || data.action_url);
    });

    return () => {
      tapSub.remove();
    };
  }, [router]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <KeyboardProvider>
            <LangProvider>
              <AuthProvider>
                <FavoritesProvider>
                  <ToastProvider>
                    <ConfirmProvider>
                      <StatusBar style="dark" />
                      <PushRegistrar />
                      <NotificationWatcher />
                      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F9F8F6" } }} />
                    </ConfirmProvider>
                  </ToastProvider>
                </FavoritesProvider>
              </AuthProvider>
            </LangProvider>
          </KeyboardProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
