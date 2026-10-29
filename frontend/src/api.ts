import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

export const API_URL = (
  process.env.EXPO_PUBLIC_BACKEND_URL || "https://kirshi-yanter-production.up.railway.app"
).replace(/\/$/, "");
const BASE = `${API_URL}/api`;

export const TOKEN_KEY = "ky_access_token";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** True when the server positively rejected our credentials (401/403).
 *  Network hiccups, timeouts and 5xx must NOT be treated as "logged out". */
export const isAuthError = (e: unknown): boolean => {
  const status = (e as Partial<ApiError> | null)?.status;
  return status === 401 || status === 403;
};

// ---------------------------------------------------------------------------
// Token storage — deliberately redundant so a session NEVER disappears.
//
// AsyncStorage is written first: unlike SecureStore it cannot be wiped by an
// Android keystore/lock-screen change, and it is readable on every platform.
// SecureStore (Keychain / EncryptedSharedPreferences) is written second and is
// preferred on read when available, keeping the token encrypted at rest.
// A failed SecureStore write is therefore non-fatal: the session stays alive.
// ---------------------------------------------------------------------------
async function secureGet(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

const tokenStore = {
  /** Cheap synchronous mirror of the session, safe for React state. */
  cached: null as string | null,

  async get(): Promise<string | null> {
    // 1. Secure, encrypted copy (preferred).
    if (Platform.OS !== "web") {
      const secure = await secureGet(TOKEN_KEY);
      if (secure) { tokenStore.cached = secure; return secure; }
    }
    // 2. Durable mirror (also the web implementation).
    try {
      const legacy = await AsyncStorage.getItem(TOKEN_KEY);
      if (legacy) {
        tokenStore.cached = legacy;
        // Self-heal: SecureStore lost the value (e.g. keystore reset) — restore it.
        if (Platform.OS !== "web") {
          SecureStore.setItemAsync(TOKEN_KEY, legacy).catch(() => {});
        }
        return legacy;
      }
    } catch { /* fall through */ }
    tokenStore.cached = null;
    return null;
  },

  async set(v: string) {
    tokenStore.cached = v;
    try { await AsyncStorage.setItem(TOKEN_KEY, v); } catch { /* ignore */ }
    try { await SecureStore.setItemAsync(TOKEN_KEY, v); } catch { /* ignore */ }
  },

  async del() {
    tokenStore.cached = null;
    try { await AsyncStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    try { await SecureStore.deleteItemAsync(TOKEN_KEY); } catch { /* ignore */ }
  },
};

export const getToken = () => tokenStore.get();
export const setToken = (v: string) => tokenStore.set(v);
export const clearToken = () => tokenStore.del();

async function request<T = any>(path: string, opts: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const { auth = false, headers, ...rest } = opts;
  const h: Record<string, string> = { "Content-Type": "application/json", ...((headers as any) || {}) };
  if (auth) {
    const t = await tokenStore.get();
    if (t) h["Authorization"] = `Bearer ${t}`;
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...rest, headers: h });
  } catch {
    // Offline / DNS / TLS failure — surface a retryable error and keep the session.
    throw new ApiError(
      "No internet connection. Please check your network and try again.",
      0,
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && (data.detail || data.message)) || `Request failed (${res.status})`;
    throw new ApiError(typeof msg === "string" ? msg : JSON.stringify(msg), res.status);
  }
  return data as T;
}

export const api = {
  // auth (phone + SMS OTP)
  /** Phone sign-in: ask the backend to SMS a 6-digit code. */
  sendPhoneOtp: (mobile: string) =>
    request<{ message: string; sent: boolean; dev_otp?: string; resend_after?: number }>("/auth/phone/otp", {
      method: "POST",
      body: JSON.stringify({ mobile }),
    }),
  /** Phone sign-in: verify the SMS code, returns our long-lived JWT. */
  verifyPhoneOtp: (mobile: string, otp: string, name?: string) =>
    request<{ access_token: string; user: any }>("/auth/phone/verify", {
      method: "POST",
      body: JSON.stringify({ mobile, otp, name }),
    }),
  me: () => request("/auth/me", { auth: true }),
  /** Complete or edit the signed-in user's profile. */
  updateProfile: (body: {
    first_name: string; last_name: string; email?: string;
    address?: string; zip_code?: string; avatar?: string;
  }) => request<any>("/auth/profile", { method: "PATCH", body: JSON.stringify(body), auth: true }),
  /** Public seller card (no mobile / email). */
  sellerProfile: (user_id: string) => request<any>(`/sellers/${user_id}`),
  /** Delete my own account (Play Store requirement). */
  deleteAccount: () => request<{ deleted: boolean; removed: any }>("/auth/account", { method: "DELETE", auth: true }),
  /** Report a listing or a user. */
  reportContent: (body: { target_type: "listing" | "user"; target_id: string; reason: string; note?: string }) =>
    request<{ reported: boolean; duplicate?: boolean }>("/reports", { method: "POST", body: JSON.stringify(body), auth: true }),
  myBlocks: () => request<{ ids: string[] }>("/blocks", { auth: true }),
  blockUser: (user_id: string) => request(`/blocks/${user_id}`, { method: "POST", auth: true }),
  unblockUser: (user_id: string) => request(`/blocks/${user_id}`, { method: "DELETE", auth: true }),
  /** Tell the backend which language this user reads (used to pick the right
   *  language for broadcast notifications). */
  setLanguage: (lang: "en" | "hi") =>
    request<{ lang: string }>("/auth/language", { method: "POST", body: JSON.stringify({ lang }), auth: true }),
  /** Silent re-issue of a long-lived token; used to keep sessions alive forever. */
  refreshSession: async () => {
    const d = await request<{ access_token: string; user: any }>("/auth/refresh", { method: "POST", auth: true });
    if (d?.access_token) await setToken(d.access_token);
    return d;
  },
  logout: () => clearToken(),

  // categories
  categories: () => request<any[]>("/categories"),

  // listings
  listings: (params: Record<string, any> = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]),
    ).toString();
    return request<any[]>(`/listings${qs ? `?${qs}` : ""}`);
  },
  myListings: () => request<any[]>("/listings/mine", { auth: true }),
  getListing: (id: string) => request<any>(`/listings/${id}`),
  createListing: (body: any) => request("/listings", { method: "POST", body: JSON.stringify(body), auth: true }),
  updateListing: (id: string, body: any) => request<any>(`/listings/${id}`, { method: "PATCH", body: JSON.stringify(body), auth: true }),
  deleteListing: (id: string) => request(`/listings/${id}`, { method: "DELETE", auth: true }),

  // favorites
  favorites: () => request<any[]>("/favorites", { auth: true }),
  favoriteIds: () => request<{ ids: string[] }>("/favorites/ids", { auth: true }),
  addFavorite: (id: string) => request(`/favorites/${id}`, { method: "POST", auth: true }),
  removeFavorite: (id: string) => request(`/favorites/${id}`, { method: "DELETE", auth: true }),

  // enquiries (buyer leads)
  createEnquiry: (listing_id: string, channel: "call" | "whatsapp") =>
    request("/enquiries", { method: "POST", body: JSON.stringify({ listing_id, channel }), auth: true }),
  myEnquiries: () => request<any[]>("/enquiries/mine", { auth: true }),
  unreadEnquiries: () => request<{ count: number }>("/enquiries/unread-count", { auth: true }),
  markEnquiriesRead: () => request("/enquiries/read-all", { method: "POST", auth: true }),

  // contact requests (gated call / whatsapp)
  createContactRequest: (listing_id: string, channel: "call" | "whatsapp") =>
    request<any>("/contact-requests", { method: "POST", body: JSON.stringify({ listing_id, channel }), auth: true }),
  incomingRequests: () => request<any[]>("/contact-requests/incoming", { auth: true }),
  myRequests: () => request<any[]>("/contact-requests/mine", { auth: true }),
  requestsForListing: (listing_id: string) =>
    request<any[]>(`/contact-requests/for-listing/${listing_id}`, { auth: true }),
  incomingPendingCount: () => request<{ count: number }>("/contact-requests/incoming/pending-count", { auth: true }),
  actOnRequest: (request_id: string, action: "accept" | "reject") =>
    request<any>(`/contact-requests/${request_id}`, { method: "PATCH", body: JSON.stringify({ action }), auth: true }),

  // notifications (in-app)
  notifications: () => request<any[]>("/notifications", { auth: true }),
  notificationsUnread: () => request<{ count: number }>("/notifications/unread-count", { auth: true }),
  markNotificationsRead: () => request("/notifications/read-all", { method: "POST", auth: true }),
  markNotificationRead: (id: string) => request(`/notifications/${id}/read`, { method: "POST", auth: true }),

  // chat threads
  startThread: (listing_id: string) =>
    request<any>("/threads", { method: "POST", body: JSON.stringify({ listing_id }), auth: true }),
  listThreads: () => request<any[]>("/threads", { auth: true }),
  getThread: (id: string) => request<any>(`/threads/${id}`, { auth: true }),
  threadMessages: (id: string) => request<any[]>(`/threads/${id}/messages`, { auth: true }),
  sendMessage: (id: string, text: string) =>
    request<any>(`/threads/${id}/messages`, { method: "POST", body: JSON.stringify({ text }), auth: true }),
  readThread: (id: string) => request(`/threads/${id}/read`, { method: "POST", auth: true }),
  threadsUnread: () => request<{ count: number }>("/threads/unread/count", { auth: true }),

  // push notifications
  registerPush: (body: { user_id: string; platform: string; device_token: string; lang?: "en" | "hi" }) =>
    request("/register-push", { method: "POST", body: JSON.stringify(body), auth: true }),

  // admin
  adminUsers: (q?: string) => request<any[]>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`, { auth: true }),
  adminToggleBan: (id: string) => request(`/admin/users/${id}/ban`, { method: "PATCH", auth: true }),
  adminDeleteUser: (id: string) => request(`/admin/users/${id}`, { method: "DELETE", auth: true }),
  adminReports: (status = "open") => request<any[]>(`/admin/reports?status=${status}`, { auth: true }),
  adminResolveReport: (id: string, status: string) =>
    request(`/admin/reports/${id}`, { method: "PATCH", body: JSON.stringify({ status }), auth: true }),
  adminAllListings: (status?: string) => request<any[]>(`/admin/listings${status ? `?status=${status}` : ""}`, { auth: true }),
  adminDeleteListing: (id: string) => request(`/admin/listings/${id}`, { method: "DELETE", auth: true }),
  adminCreateCategory: (body: any) => request("/categories", { method: "POST", body: JSON.stringify(body), auth: true }),
  adminDeleteCategory: (key: string) => request(`/categories/${key}`, { method: "DELETE", auth: true }),
  adminContactRequests: (status?: string) => request<any[]>(`/admin/contact-requests${status ? `?status=${status}` : ""}`, { auth: true }),
  adminThreads: () => request<any[]>("/admin/threads", { auth: true }),
  adminThread: (id: string) => request<any>(`/admin/threads/${id}`, { auth: true }),
  adminThreadMessages: (id: string) => request<any[]>(`/admin/threads/${id}/messages`, { auth: true }),

  // admin broadcast notifications
  adminPushStatus: () =>
    request<{
      configured: boolean; provider: string; devices: number;
      devices_hi: number; devices_en: number; users: number; fcm_project: string | null;
    }>("/admin/push-status", { auth: true }),
  adminTranslate: (text: string, to: "hi" | "en" = "hi") =>
    request<{ text: string; provider: string }>("/admin/translate", {
      method: "POST", body: JSON.stringify({ text, to }), auth: true,
    }),
  adminBroadcast: (body: { title: string; message: string; title_hi?: string; message_hi?: string; deeplink?: string; also_in_app?: boolean }) =>
    request<any>("/admin/broadcast", { method: "POST", body: JSON.stringify(body), auth: true }),
  adminBroadcastTest: (body: { title: string; message: string; title_hi?: string; message_hi?: string; deeplink?: string; also_in_app?: boolean }) =>
    request<any>("/admin/broadcast/test", { method: "POST", body: JSON.stringify(body), auth: true }),
  adminBroadcasts: () => request<any[]>("/admin/broadcasts", { auth: true }),

  // app settings (location visibility)
  getSettings: () => request<{ show_location: boolean }>("/settings"),
  adminUpdateSettings: (body: { show_location: boolean }) =>
    request<{ show_location: boolean }>("/settings", { method: "PATCH", body: JSON.stringify(body), auth: true }),

  // upload (returns {path, url})
  uploadFile: async (uri: string, name: string, type: string) => {
    const token = await tokenStore.get();
    if (Platform.OS === "web") {
      const form = new FormData();
      const blob = await (await fetch(uri)).blob();
      form.append("file", blob, name);
      const res = await fetch(`${BASE}/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(data.detail || "Upload failed", res.status);
      return data as { path: string; url: string };
    }
    // Native: use expo-file-system's multipart upload. This performs a true
    // native multipart request and avoids the Expo fetch FormData limitation
    // ("Unsupported FormDataPart implementation") when appending a file object.
    const result = await FileSystem.uploadAsync(`${BASE}/upload`, uri, {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      mimeType: type,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    let data: any = {};
    try { data = JSON.parse(result.body || "{}"); } catch { /* non-JSON error body */ }
    if (result.status < 200 || result.status >= 300) {
      throw new ApiError(data.detail || `Upload failed (${result.status})`, result.status);
    }
    return data as { path: string; url: string };
  },
};

export const fileUrl = (path: string) => `${BASE}/files/${path}`;
