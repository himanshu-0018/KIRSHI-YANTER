import type { StringKey } from "./i18n";

/** Server errors arrive from FastAPI as English `detail` strings. Anything the
 *  user can realistically trigger is looked up here and re-rendered in the
 *  language they picked, instead of leaking English into a Hindi session. */
const SERVER_ERROR_KEYS: { match: RegExp; key: StringKey }[] = [
  { match: /at least\s*(\d+)\s*photos/i, key: "min_photos_error" },
  { match: /file too large|too large \(max/i, key: "file_too_large" },
  { match: /email already registered/i, key: "err_email_registered" },
  { match: /no account found/i, key: "err_no_account" },
  { match: /account has been banned|account banned/i, key: "err_banned" },
  { match: /invalid or expired code/i, key: "err_otp_invalid" },
  { match: /code expired/i, key: "err_otp_expired" },
  { match: /invalid code/i, key: "err_otp_wrong" },
  { match: /cannot chat on your own listing/i, key: "err_own_listing" },
  { match: /listing not found/i, key: "listing_not_found" },
  { match: /request already handled/i, key: "err_request_handled" },
  { match: /only the ad owner can respond/i, key: "err_not_owner" },
  { match: /^not allowed$/i, key: "err_not_allowed" },
  { match: /no internet connection/i, key: "err_offline" },
  { match: /invalid category/i, key: "err_invalid_category" },
  { match: /category key exists/i, key: "err_category_exists" },
  { match: /invalid or expired session|not authenticated|invalid token/i, key: "err_session" },
  { match: /fill all required/i, key: "fill_required" },
  { match: /push is not configured/i, key: "err_push_not_configured" },
  { match: /no devices registered/i, key: "err_no_devices" },
  { match: /no registered device for this admin/i, key: "err_no_admin_device" },
  { match: /fcm rejected/i, key: "err_push_failed" },
  { match: /valid 10-digit mobile/i, key: "phone_invalid" },
  { match: /please wait .* before requesting/i, key: "err_too_many_requests" },
  { match: /could not send the code/i, key: "err_sms_failed" },
];

/**
 * Translate a backend error message into the active language.
 * Falls back to the raw message when nothing matches, so nothing is swallowed.
 */
export function translateApiError(raw: unknown, t: (k: StringKey) => string): string {
  const msg = typeof raw === "string" ? raw : (raw as Error)?.message || "";
  if (!msg) return t("request_failed");
  for (const { match, key } of SERVER_ERROR_KEYS) {
    if (match.test(msg)) return t(key);
  }
  return msg;
}
