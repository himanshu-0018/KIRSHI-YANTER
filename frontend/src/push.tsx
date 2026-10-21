import React, { useEffect } from "react";
import { AppState, Linking, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";
import { useAuth } from "./auth-context";
import { useLang } from "./i18n";
import { useToast } from "./toast";

/** Request permission, get the native device token and register it with the backend.
 *  The app language is sent along so broadcasts can arrive in the right language. */
export async function registerForPush(userId: string, lang: "en" | "hi" = "en"): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return;
    const tokenResp = await Notifications.getDevicePushTokenAsync();
    await api.registerPush({
      user_id: userId,
      platform: Platform.OS,
      device_token: String(tokenResp.data),
      lang,
    });
  } catch {
    /* push registration is non-blocking (e.g. Expo Go / web / no FCM) */
  }
}

/** Mounted once inside the auth + toast providers. Registers the device on login,
 *  whenever the app returns to the foreground, and when the language changes. */
export const PushRegistrar: React.FC = () => {
  const { user } = useAuth();
  const { lang } = useLang();
  const toast = useToast();

  useEffect(() => {
    if (Platform.OS === "web" || !user) return;

    // Keep the server-side language preference current even if the user has
    // denied notification permission (it still drives the in-app bell copy).
    api.setLanguage(lang).catch(() => {});
    registerForPush(user.user_id, lang);

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") registerForPush(user.user_id, lang);
    });

    (async () => {
      try {
        const { status, canAskAgain } = await Notifications.getPermissionsAsync();
        if (status !== "denied" || canAskAgain) return;
        const lastNudge = await AsyncStorage.getItem("pushNudgeAt");
        const oneWeek = 7 * 24 * 60 * 60 * 1000;
        if (lastNudge && Date.now() - Number(lastNudge) <= oneWeek) return;
        await AsyncStorage.setItem("pushNudgeAt", String(Date.now()));
        toast.show("Turn on notifications in Settings to get message alerts", "info");
        setTimeout(() => Linking.openSettings(), 1500);
      } catch {
        /* ignore */
      }
    })();

    return () => sub.remove();
  }, [user, toast, lang]);

  return null;
};
