import type { ConfirmationResult } from "@react-native-firebase/auth";
import type { StringKey } from "./i18n";

/** The confirmation object returned by signInWithPhoneNumber can't be passed
 *  through navigation params (it's a native object), so it lives here between
 *  the phone-entry screen and the code-entry screen. */
let confirmation: ConfirmationResult | null = null;

export const setPhoneConfirmation = (c: ConfirmationResult | null) => {
  confirmation = c;
};

export const getPhoneConfirmation = () => confirmation;

/** The country code is fixed, so screens only collect the 10-digit national number. */
export const toE164 = (tenDigits: string) => `+91${tenDigits.replace(/\D/g, "").slice(-10)}`;

export const isValidIndianMobile = (tenDigits: string) => /^[6-9]\d{9}$/.test(tenDigits.replace(/\D/g, ""));

/** Turn Firebase's raw error codes into something a farmer can act on. */
export function firebaseAuthErrorMessage(err: any, t: (k: StringKey) => string): string {
  const code = String(err?.code || "");
  if (code.includes("invalid-phone-number")) return t("phone_invalid");
  if (code.includes("too-many-requests")) return t("err_too_many_requests");
  if (code.includes("quota-exceeded")) return t("err_sms_quota");
  if (code.includes("app-not-authorized") || code.includes("missing-client-identifier")) {
    return t("err_app_not_authorized");
  }
  if (code.includes("invalid-verification-code")) return t("err_code_invalid");
  if (code.includes("session-expired") || code.includes("code-expired")) return t("err_code_expired");
  return err?.message ? String(err.message) : t("request_failed");
}
