import React from "react";
import {
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from "react-native";
import Constants from "expo-constants";

declare const require: (id: string) => any;

/** `react-native-keyboard-controller` needs a native view that Expo Go does not
 *  ship. Merely importing it can succeed there (the failure only happens when
 *  the native view renders), so we decide from the runtime environment first and
 *  never even require it inside Expo Go.
 *
 *  In a real Android/iOS build the genuine components are re-exported unchanged,
 *  so production behaviour - including the keyboard fix in chat - is identical. */
const isExpoGo = Constants.executionEnvironment === "storeClient";

let native: any = null;
if (!isExpoGo) {
  try {
    native = require("react-native-keyboard-controller");
  } catch {
    native = null; // module not linked in this build - fall back gracefully
  }
}

/** True when the real keyboard controller is in use (i.e. a native build). */
export const hasNativeKeyboard = !!native;
/** True inside Expo Go, where some native features are unavailable. */
export const isStoreClient = isExpoGo;

const Passthrough: React.FC<{ children?: React.ReactNode }> = ({ children }) => <>{children}</>;

export const KeyboardProvider: React.FC<{ children: React.ReactNode }> =
  native?.KeyboardProvider ?? Passthrough;

/** In Expo Go the composer simply stays put; it does not follow the keyboard. */
export const KeyboardStickyView: React.FC<any> =
  native?.KeyboardStickyView ??
  (({ children, offset, enabled, style, ...rest }: any) => (
    <View style={style} {...rest}>{children}</View>
  ));

export const KeyboardChatScrollView: any =
  native?.KeyboardChatScrollView ??
  React.forwardRef<any, any>(({ children, style, contentContainerStyle, ...rest }, ref) => (
    <ScrollView
      ref={ref}
      style={style}
      contentContainerStyle={contentContainerStyle}
      keyboardShouldPersistTaps="handled"
      {...rest}
    >
      {children}
    </ScrollView>
  ));

export const KeyboardAvoidingView: React.FC<any> =
  native?.KeyboardAvoidingView ??
  (({ children, ...rest }: any) => (
    <RNKeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      {...rest}
    >
      {children}
    </RNKeyboardAvoidingView>
  ));
