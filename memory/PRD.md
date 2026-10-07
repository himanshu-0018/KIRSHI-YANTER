# Krishi Yanter – PRD

## Vision
OLX-style marketplace for Indian farmers to buy & sell agricultural equipment: tractors, trolleys, rotavators, cultivators, seed drills, disc harrows, threshers, sprayers, reapers.

## MVP Features
1. **Language**: English/Hindi toggle (first-launch chooser + Profile toggle).
2. **Auth**: Email + password signup with 6-digit email OTP verification (Emergent Resend when `EMERGENT_EMAIL_KEY` set; falls back to returning `dev_otp` in signup/resend response). JWT (7-day) stored in SecureStore/AsyncStorage.
3. **Admin**: Seeded admin (`admin@krishiyanter.com`) can create/delete categories.
4. **Categories**: 9 default categories seeded on startup. Admin can add more.
5. **Listings**: 
   - Home feed with search + category chip filter + 2-col grid.
   - Dynamic multi-step Sell form (per-schema: tractor / trolley / rotavator / generic). Steps: details → photos → price & seller.
   - Images stored via Emergent Object Storage; served through `/api/files/{path}`.
   - Listing detail with photo carousel, specs grid, Call & WhatsApp CTAs.
   - My Ads tab with delete.

## Backend
- FastAPI + MongoDB (motor).
- Routes prefixed `/api`:
  - `POST /auth/signup`, `/auth/verify-email`, `/auth/login`, `/auth/resend-otp`, `GET /auth/me`
  - `GET /categories`, `POST /categories` (admin), `DELETE /categories/{key}` (admin)
  - `POST /upload`, `GET /files/{path}`
  - `POST /listings`, `GET /listings`, `GET /listings/mine`, `GET /listings/{id}`, `DELETE /listings/{id}`
- JWT HS256, bcrypt passwords, 6-digit OTP (HMAC-SHA256 pepper), TTL-expiring OTP docs.

## Frontend
- Expo Router with tabs: Home / Sell / My Ads / Profile.
- Stack routes: `/`, `/language`, `/login`, `/signup`, `/verify`, `/listing/[id]`.
- Design: iOS-Native Clean, earthy palette (`#2A6F41` forest green + `#D48D1D` harvest gold).

## Future
- Boost listings via Razorpay (requires user to add keys).
- Video upload per listing.
- Chat between buyers/sellers.
- SMS OTP (Twilio) + Google Sign-In.

## Feature Set — iteration 2
- **Admin Panel** (`/admin`): accessible from Profile when `user.role === "admin"`. Three segments:
  - Manage Categories: create (emoji, key, label_en, label_hi, schema_type) + delete.
  - Manage Users: search by name/email/mobile; ban/unban (admin accounts protected).
  - All Listings: filter by active/deleted; admin can soft-delete any listing.
- **Favorites**: `POST/DELETE /api/favorites/{id}`, `GET /api/favorites`, `GET /api/favorites/ids`. Heart button on home cards + detail page. New `Saved` bottom-tab. My Ads moved under Profile → "My Listings" row.
- **Buyer Enquiries + Chat Inbox**: Each listing-buyer pair becomes a thread. Buyers tap **Chat** on the listing detail (or Call/WhatsApp, which also opens a thread) to message the seller. Both parties exchange messages in a real chat UI (bubbles, timestamps, auto-polling every 4s). Unread badge on Profile → Messages row (polls every 15s) auto-clears when a thread is opened. All threads list shows last message preview with role tag (Buyer/Seller).
- **Live Email Verification**: EMERGENT_EMAIL_KEY wired. 6-digit OTP is now delivered to the user's real inbox via Resend; dev_otp is no longer returned in the signup response.
- **Banned users**: cannot log in and existing JWTs are rejected on protected routes.

## Feature Set — iteration 3 (June 2026)
Implemented in response to 4 user-requested changes:
1. **Persistent session (back-stack guard)**: Once logged in, the hardware/UI back button never returns to Login. `login.tsx`, `signup.tsx`, `verify.tsx` short-circuit with `<Redirect href="/(tabs)" />` when a user is present; `(tabs)/_layout.tsx` redirects to `/login` when logged out. User only leaves via Logout.
2. **Working delete + confirm**: Fixed `GET /api/listings/mine` to exclude soft-deleted listings (root cause: deleted items kept showing). Added a reusable `ConfirmProvider` (`src/confirm.tsx`) bottom-sheet; My Ads and Admin (listings + categories) now confirm before delete and show success/error toasts.
3. **Request-gated Call/WhatsApp**: New `contact_requests` collection + endpoints (`POST /contact-requests`, `/incoming`, `/mine`, `/for-listing/{id}`, `/incoming/pending-count`, `PATCH /contact-requests/{id}`). Buyer requests contact → seller accepts/rejects in `/requests` (Received/Sent) → buyer's listing detail unlocks working Call/WhatsApp only after acceptance.
4. **In-app notifications (+ push)**: New `notifications` collection + endpoints (`GET /notifications`, `/unread-count`, `POST /read-all`, `/{id}/read`). `create_notification()` persists + relays an Emergent push. Bell badge on Home header, `/notifications` center, and a `NotificationWatcher` toast watcher. Events: request received (seller), request accepted/declined (buyer).
5. **Admin oversight**: `GET /admin/contact-requests` (Deals), `GET /admin/threads` + `GET /admin/threads/{id}/messages` (Chats). Admin dashboard gained **Deals** and **Chats** tabs; chats open a read-only viewer `/admin-chat/[id]`.
- Messages inbox (`/threads`) now filters to `channel == "chat"` so contact requests no longer pollute it.

