<<<<<<< HEAD
# ShopOn

A live-shopping mobile app inspired by the live-auction + short-video shopping
format: live show discovery, short-video feed, live selling rooms with
real-time auctions, shop grid, cart, and checkout.

## Windows quick start (easiest)

1. **Delete any old unzipped copy first** (or rename it `app-old`) — mixing
   old and new folders causes blank-page / "Missing script" errors.
2. Unzip the download. Avoid keeping the project inside OneDrive if you
   can (e.g. use `C:\dev\app`) — OneDrive sync can lock files and slow
   installs badly.
3. Open the unzipped `app` folder and **double-click
   `run-shopon-web.bat`**. It checks Node is installed, runs
   `npm install` on first run, then starts the web app and opens your
   browser (http://localhost:8081). Keep that window open; Ctrl+C stops.
   For phone instead, double-click `run-shopon-mobile.bat` and scan the
   QR code with Expo Go.

Prefer PowerShell? Older PowerShell does **not** accept `&&` — run one
command per line, from the root `app` folder (not `apps\mobile`):

```powershell
cd C:\dev\app
npm install
npm run dev:web
```

Requires Node.js 20+ from https://nodejs.org. If the browser shows an
old blank page, hard-refresh with Ctrl+Shift+R.

## Design / branding

ShopOn branding (from the owner's logo + reference screenshots): hot-pink
primary (`#f4005f`), white background, near-black text, rounded cards.
Tagline: **Every Win Matters** — the "Watch on ShopOn" banner
(`apps/mobile/assets/shopon-banner.png`) shows on the sign-in screen,
the Home hero strip, and the Sell tab.
Design tokens live in `apps/mobile/src/theme.ts`; logo/icon/splash assets
(cropped from the supplied logo) are in `apps/mobile/assets/` and wired in
`app.json`. The live room keeps a dark stage behind video/chat.

Bottom navigation: **Home** (search, category tiles — For You / Trading
Cards / Sneakers / Electronics — banner hero, and live show cards; tap one
to enter the live room) · **Explore** (Feed / Shop segment toggle) ·
**Sell** (center +; seller dashboard + go-live for sellers, become-a-seller
for buyers) · **Cart** · **Account** (profile with Buyer/Seller badge,
Help & Legal, sign out).

## Sign-in, demo accounts & backend endpoint

Open **Account → Switch account** (or sign out) for the ShopOn sign-in
screen:

- **Buyer / Seller login selector** — pink segmented control at the top
  of the auth card. Registering as Seller asks for a shop name and creates
  a seller profile; logging in from the wrong tab returns
  `403 "This is a Buyer account. Switch to Buyer login."` (or vice versa).
  Seller login lands on the Sell dashboard, Buyer login on Home.
- **Email/Password Login & Register** — real JWT auth in real mode
  (`EXPO_PUBLIC_USE_MOCKS=false`): `POST /auth/login` / `/auth/register`
  (both accept `accountType`), tokens in expo-secure-store, auto-refresh
  on 401. See "Auth (JWT)" and "Buyer & Seller accounts".
- **Quick Switch Demo Accounts** — Demo Seller (Seller badge) / Priya /
  Arjun (Buyer badges). In real mode selecting one performs a real login
  with the seeded demo credentials (below); in mock mode it's an instant
  local identity + role switch, no backend needed.
- **Backend API Endpoint (Mobile / LAN)** — type a LAN URL
  (e.g. `http://192.168.1.7:4000`) and **Apply**, or **Use Render Cloud**
  (placeholder `RENDER_API_URL` in `src/lib/settings.ts` — replace with
  your deployed service URL), or **Reset Default** (back to
  `EXPO_PUBLIC_API_URL`). The saved endpoint is persisted and read by
  `src/lib/api.ts` and `src/lib/socket.ts`, so you can point a phone at a
  LAN or cloud API without rebuilding. Mock mode needs no backend.

Monorepo layout:

```
apps/mobile   Expo + React Native + TypeScript (expo-router)
apps/api      NestJS modular monolith + Prisma + Socket.IO
docker-compose.yml   Postgres 16 + Redis 7 for local dev
```

See `../ARCHITECTURE.md` for the full architecture plan this scaffold follows.

## Quick start

Prerequisites: Node 20+, Docker (for Postgres/Redis), Expo Go app on your
phone (or an iOS/Android simulator) for mock mode. **Real live video needs
a development build** — LiveKit's native WebRTC module is not in Expo Go
(see "Live video (LiveKit)" below).

```bash
npm install            # installs both workspaces (lockfile included)
```

> Verified end-to-end on 2026-12-19 (Node 24): clean install, API +
> mobile typecheck, `expo-doctor` 18/18, Prisma migrate + seed against
> Postgres 16, API endpoints, Socket.IO smoke tests (chat/bid and
> auction closing), and `expo export` Android bundle. If you previously
> hit an `ERESOLVE` peer conflict mentioning `expo@54`, pull this
> version — `@config-plugins/react-native-webrtc` is pinned to `13.0.0`
> (the SDK 54-compatible release; 15.x requires Expo ≥56) and
> `@expo/vector-icons` to `~15.0.3`. No `--legacy-peer-deps` needed.

### Mobile app (works standalone on mock data)

```bash
cp apps/mobile/.env.example apps/mobile/.env   # optional; defaults are fine
npm run dev:mobile
```

Scan the QR code with Expo Go. The app runs entirely on the mock data layer
in `apps/mobile/src/data/mock.ts` until you point it at the API.

### Web (browser)

```bash
npm run dev:web        # or: npm run dev:mobile, then press w
```

Opens the app in your browser (Expo web, usually http://localhost:8081).
Everything renders and works — Home, Explore, sign-in, dashboard, live
room chat/bids — except real LiveKit video, which is native-only: on web
the live stage shows the demo/fallback placeholder. Auth tokens are stored
in browser local storage on web (native builds use the keychain/keystore
via expo-secure-store). Web support needs `react-native-web`, `react-dom`,
and `@expo/metro-runtime` (already in `apps/mobile/package.json`); without
them the browser shows a blank white page.

### API + database

```bash
npm run db:up                                   # Postgres + Redis
cp apps/api/.env.example apps/api/.env          # set JWT_SECRET + JWT_REFRESH_SECRET
cd apps/api
npx prisma migrate dev                          # apply included migration
npx prisma db seed                              # sample catalog + demo users
cd ../..
npm run dev:api                                 # http://localhost:3000
curl http://localhost:3000/health
```

To make the mobile app call the API, set `EXPO_PUBLIC_API_URL` in
`apps/mobile/.env` (use your computer's LAN IP, not localhost, when testing
on a physical phone, e.g. `http://192.168.1.10:3000`) and
`EXPO_PUBLIC_USE_MOCKS=false`, then sign in on the Sign-in screen (seeded
demo logins below, or register). Home, Explore (feed + shop), product
detail, the live room (chat, bids, viewer count), and LiveKit tokens all
use the real API in non-mock mode — see "Home & Explore data wiring"
and "Real-time chat & bids (Socket.IO)" below. Browsing needs no auth.

## Auth (JWT)

Email/password auth with short-lived access tokens + rotating refresh
tokens (`@nestjs/jwt` + passport-jwt + bcryptjs):

- `POST /auth/register {name,email,password}` and
  `POST /auth/login {email,password}` → `{user, accessToken,
  refreshToken, tokenType, expiresIn}`. Duplicate email → `409`, wrong
  credentials → generic `401`, password min 8 chars, hashes never returned.
- Access token: 15 min, `Authorization: Bearer …`. Refresh token: 30 days,
  stored server-side only as a SHA-256 hash (`refresh_tokens` table).
  `POST /auth/refresh {refreshToken}` **rotates** (presented token is
  revoked; replaying a revoked token revokes all the user's sessions).
  `POST /auth/logout {refreshToken}` revokes it. `GET /auth/me` is guarded.
- Secrets: set `JWT_SECRET` and `JWT_REFRESH_SECRET` in `apps/api/.env`
  (`openssl rand -hex 32` each — different values). Production refuses to
  start without them; development falls back to insecure defaults with a
  warning. Schema change: `User.passwordHash` + `RefreshToken` model —
  included in the initial migration.
- **Protected** (Bearer required, identity from the token, body
  `userId`/`sellerId`/`buyerId` ignored): create product, create/start/
  end/pin show, create auction, REST bid, create/list/get orders (own
  orders only; sellers see their sales), LiveKit token. Ownership: only
  the show's seller can start/end/pin it, create auctions in it, or pin
  their own products. **Public reads**: health, products list/detail,
  live shows, show + active-auction state, auction detail.
- **Socket.IO**: the access token rides in the handshake
  (`auth: {token}`). Unauthenticated sockets may join and watch;
  chat/bids are rejected ("Sign in to chat/bid") until signed in.
- **Mobile**: tokens in expo-secure-store, session restored on launch,
  one automatic refresh+retry on 401 (`src/lib/auth.ts`, `src/lib/api.ts`),
  socket handshake + LiveKit fetch carry the token. Sign out revokes the
  refresh token and clears storage. Mock mode is unchanged (local demo
  switching, no network).
- **Seeded demo logins** (password `shopon123` for all; local/demo only):
  `seller@example.com` (SELLER, Demo Seller, hosts), `buyer1@example.com`
  (BUYER, Priya), `buyer2@example.com` (BUYER, Arjun). The seed prints
  these with roles. OTP endpoints still exist (provider stub) and now
  issue the same JWT pair on verify, with the same Buyer/Seller rules.

## Buyer & Seller accounts

Every account has an `accountType`: **BUYER** (default) or **SELLER**
(Prisma enum on `User`, mirrored in the JWT claim, `/auth/me`, and auth
responses; `isSeller` is kept in sync for older clients).

- **Register** `POST /auth/register {name,email,password,accountType?,
  shopName?}` — SELLER also creates a `SellerProfile` (shop name derived
  + uniquified when omitted). **Login** `POST /auth/login
  {email,password,accountType?}` — when `accountType` is sent and doesn't
  match the account, `403` with a "Switch to Buyer/Seller login" message
  (checked only after the password verifies). OTP verify follows the same
  rules. Schema change: included in the initial migration.
- **Seller-only** (`JwtAuthGuard` + `SellerGuard`, 403 for buyers, on top
  of ownership checks): create product, create/start/end/pin show, create
  auction, LiveKit host token, seller dashboard. Bidding, orders and chat
  stay open to both — sellers can buy too.
- **Become a seller**: `POST /auth/become-seller {shopName?}` (guarded)
  upgrades BUYER → SELLER, creates the profile, and returns fresh tokens
  (the role is a JWT claim). Idempotent for existing sellers. In the app:
  Sell tab → Become a seller (mock mode upgrades locally).
- **Demo logins by role** (password `shopon123`): Seller —
  `seller@example.com`; Buyers — `buyer1@example.com` (Priya),
  `buyer2@example.com` (Arjun).

## Seller dashboard

Sell tab for sellers is a creative dashboard ("Every Win Matters"): shop
header with rating/followers and a big Go Live button, KPI cards (today's
revenue, orders, avg. winning price, followers), a 7D/30D revenue bar
chart (plain Views, pink gradients), quick actions, a payouts card
(estimated/demo until payments land), up-next/latest show, top products,
and recent orders with status pills. The go-live form sits below it.

Data: `GET /seller/dashboard` (JWT + SELLER only) aggregates revenue
today/7d/30d with a 7-day trend delta and daily series, order count +
recent orders, product count + top products by revenue, show count +
latest/next show, auction stats (total bids, avg. winning price, items
sold via auction), and follower count. Money is paise; revenue counts
PAID/SHIPPED/DELIVERED orders. Mock mode uses rich mock data
(`mockSellerDashboard`) so it looks great in Expo Go; the seed creates
demo orders/products/an ended auction/followers/a scheduled show so the
real dashboard isn't empty either.

## Home & Explore data wiring

Home and Explore read the real API in non-mock mode
(`EXPO_PUBLIC_USE_MOCKS=false`); mock mode returns the identical DTO
shapes from `src/data/mock.ts` via `src/lib/api.ts`, so screens don't
branch on mode. The persisted Backend API Endpoint setting (Sign-in
screen) is honored, and changing it reloads Home/Explore. No auth is
required to browse; like/save/follow stay local (TODO endpoints).

Public discovery endpoints (clean DTOs — seller summaries never carry
`passwordHash`/`payoutRef`, money is paise, cards carry gradient/emoji
placeholder art until uploads exist):

- `GET /categories` — fixed category list merged with product/show
  counts (For You is client-side).
- `GET /shows/live?category=&q=` — live + scheduled show cards (live
  first): seller (shop name, initials, rating, followers), category
  (from the pinned product), thumbnail seed, real socket viewer count,
  pinned product, active auction (current price, endsAt).
  `GET /shows?status=scheduled` for one bucket.
- `GET /feed?cursor=&category=&limit=` — mixed `live | video | product`
  items, scored live-first then recency/engagement, cursor pagination
  (`{items, nextCursor}`).
- `GET /products?category=&q=&sort=&page=&limit=` — search across
  title/description/category/shop name; `sort` is `newest` (default),
  `popular`, `price_low`, `price_high`; returns
  `{items, page, limit, total, hasMore}`. `GET /products/:id` includes
  the seller summary.
- `GET /search?q=` — combined `{products, shows, sellers}`.

Mobile: Home fetches categories + shows (tiles filter, pull-to-refresh,
loading/error-retry/empty states, search submits into Explore → Shop
with the query); Explore Feed pages `GET /feed` (live → live room,
video/product → product detail, pull-to-refresh, load-more on scroll);
Shop uses category chips + sort + search with a sellers/live-shows
strip from `GET /search`, paginated load-more, and add-to-cart with
real product ids/prices; product detail fetches `GET /products/:id`.

Seed catalog (`npx prisma db seed`, idempotent): 5 sellers
(kicks.kart, cardvault_live, tech.trove, retro.rack, glow.lab) across
Sneakers/Trading Cards/Electronics/Fashion/Beauty, 16+ active
products, live shows with pinned products + auctions (cardvault,
tech, kicks), scheduled shows (retro, glow, Friday Grail Breaks), and
shoppable videos pointing at products. Re-run the seed to refresh
ended auctions; it prints catalog counts.

## Live video (LiveKit)

Live rooms use [LiveKit](https://livekit.io): the host publishes camera+mic,
viewers subscribe only. Tokens are minted by the API
(`POST /shows/:id/livekit-token`) — host if you are the show's seller,
viewer otherwise — so the API secret never ships in the app.

### 1. Create a LiveKit Cloud project

1. Sign up at <https://cloud.livekit.io> and create a project.
2. In the project, go to **Settings → Keys** and create/copy an API key.
3. Put the values in `apps/api/.env` (never commit this file):

   ```bash
   LIVEKIT_URL=wss://your-project.livekit.cloud
   LIVEKIT_API_KEY=<your key>
   LIVEKIT_API_SECRET=<your secret>
   ```

   Leave them blank to stay in demo mode: the token endpoint returns `503`
   and the app shows a "Live video not configured — demo mode" placeholder
   instead of crashing.

### 2. Build a dev build (Expo Go will NOT work)

LiveKit needs native WebRTC code, so real video requires an Expo
**development build** (`expo-dev-client` is already a dependency, and the
`@livekit/react-native-expo-plugin` + `@config-plugins/react-native-webrtc`
plugins and camera/mic permissions are already in `apps/mobile/app.json`):

```bash
cd apps/mobile
npx expo run:ios        # or: npx expo run:android
# …or an EAS dev build:  eas build --profile development --platform ios
```

Then start Metro with `npx expo start --dev-client` and open the dev build
(not Expo Go). Note: iOS Simulator can't publish camera/mic — use a real
device to host; a second device/simulator can join as viewer.

### 3. See real video

1. API + DB running, LiveKit keys set (above), `npm run dev:api`.
2. `apps/mobile/.env`: `EXPO_PUBLIC_USE_MOCKS=false`,
   `EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:3000`.
3. Sign in as the seller (`seller@example.com` / `shopon123`, or Quick
   Switch → Demo Seller), open the dev build → **Sell** (+) → Go live.
   This creates + starts a show via the API and joins you as host (the
   LiveKit token's role comes from your JWT) with mute / camera / flip.
4. Join the same show from another device signed in as a buyer to see
   the viewer (subscribe-only) experience.

If anything in that chain is missing (mock mode, no keys, Expo Go, API
down), the live room falls back to the placeholder stage with a demo-mode
badge and the reason — chat/bidding keep working over Socket.IO (below).

## Real-time chat & bids (Socket.IO)

In non-mock mode the live room is fully server-driven. The mobile app joins
the Socket.IO room `show:{showId}` on the API origin
(`EXPO_PUBLIC_API_URL`), and:

- **Chat** is sent/received over the socket and persisted to
  `chat_messages`; joining clients get the last 30 messages.
- **Bids** go over the socket with an idempotency key; the server validates
  them in a DB transaction (row lock, min increment, anti-sniping +10s) and
  broadcasts `bid_placed` / `auction_extended` to the whole room. Bids
  placed over REST (`POST /auctions/:id/bid`) broadcast the same way, as do
  product pins (`product_pinned`) and new auctions (`auction_started`).
- **Viewer count** is real (tracked per room, including disconnects), the
  countdown syncs to the server's `endsAt`, and outbid / bid-rejected /
  reconnecting states show in the room. On (re)connect the client re-joins
  and resyncs from the server's `show_state` snapshot; the active auction
  is also available over REST at `GET /shows/:id/auction`.
- Identity is the JWT from the socket handshake. Signed-out sockets can
  watch (viewer count, chat feed, bids) but chat/bid are rejected.

Mock mode (`EXPO_PUBLIC_USE_MOCKS=true`, the default) is unchanged: the
room simulates chat and rival bids locally with no network.

### Test with two clients

Fastest check — no phones needed. With the API + DB running and seeded
(the seed prints this command with the show id):

```bash
npm install   # once, from repo root
SHOW_ID=<seeded show id> npm run smoke:socket
```

The script (`scripts/socket-smoke-test.mjs`) logs in as the two seeded
demo buyers, connects two authenticated socket clients to the seeded
show, sends chat and a bid from one, and passes when the other receives
both broadcasts — plus a third anonymous client that must be able to
watch but not chat. Re-run `npx prisma db seed` (in `apps/api`) if the
seeded auction has ended — it refreshes it.

On devices: run the app on two phones/simulators with
`EXPO_PUBLIC_USE_MOCKS=false`, the same `EXPO_PUBLIC_API_URL`
(`http://<LAN-IP>:3000` on physical phones), signed in as **different**
demo buyers (Quick Switch: Priya on one, Arjun on the other). Open the
seeded live show on both — chat, bids, outbid notices, and the viewer
count should mirror in real time. (Real video additionally needs the
LiveKit dev build above; chat/bids work in Expo Go.)

## Auction closing & winner orders

Auctions close **server-side** — clients never declare a winner. Three
paths, one code path (`AuctionsService.closeAuction`):

- **Closing sweep**: `@nestjs/schedule` interval (every 3s,
  `AuctionClosingService`) finds `LIVE` auctions with `endsAt <= now`
  and closes them. Each close re-checks `endsAt` under a row lock, so
  anti-sniping extensions (+10s) are always respected, and a bid racing
  the sweep either lands first (extending the clock) or is rejected.
- **Seller hammer**: `POST /auctions/:id/close` (JWT + SELLER + show
  owner) ends an auction immediately — the live room shows an
  "End auction now" button to the host.
- **Show end**: `POST /shows/:id/end` closes every live auction in the
  show first, then ends the show.

Closing is **idempotent and race-safe**: the auction row is locked
(`FOR UPDATE`) in a transaction, the `LIVE -> ENDED` flip is a
conditional update, and `Order.auctionId` is unique — sweep, hammer, and
show-end can race, but exactly one winner order is ever created and
`auction_ended` is broadcast exactly once. Schema change: `Order.auctionId`
(unique, nullable), `Auction.endedAt`, [status, endsAt]` index — included in the initial migration.

On close **with a winner**: auction `ENDED` (+ `endedAt`), an order for
the winner (`PENDING_PAYMENT`, subtotal = winning bid, + ₹49 flat
shipping — same rule as checkout), an `AUCTION` order item, a pending
`Payment` placeholder (provider `none` until Razorpay), stock decremented
(guarded, never negative), and notifications for winner (`auction_won`)
and seller (`item_sold`). **No bids**: `ENDED`, no order. Either way the
room gets `auction_ended {auctionId, winnerId, winnerName,
finalPricePaise, orderId}`; late joiners get `lastEndedAuction` in
`show_state` / `GET /shows/:id/auction`. Late bids after `endsAt` are
rejected ("Auction is not live").

Mobile: at zero the live room shows **"Closing…"** until `auction_ended`
arrives; the winner sees a celebratory banner with final price +
View order / Pay now (pay is a stub notice until Razorpay), everyone
else sees "Sold to … for ₹X" / "Auction ended — no bids", and bidding
disables. **Orders** (Account → Orders, or the win banner) lists
purchases + sales from `GET /orders` including auction wins;
**Notifications** (Home bell with unread badge, Account row) reads
`GET /notifications` with mark-read / mark-all-read
(`POST /notifications/:id/read`, `POST /notifications/read-all`, guarded,
own only). Seller dashboard: winner orders appear in recent orders
immediately; revenue still counts only PAID/SHIPPED/DELIVERED, so a
pending-payment win doesn't inflate revenue until it's paid.

Test it: the seed creates a **60-second closing-demo auction** on its own
show (prints `closingDemoShowId` / `closingDemoAuctionId`). Join that
show as a buyer, bid, and within ~60s the sweep closes it — banner,
order, and notifications appear. Or run the full scripted check
(seller creates a 12s auction, buyer bids, asserts `auction_ended` +
winner order + notification):

```bash
SHOW_ID=<seeded show id> SMOKE_CLOSE=1 npm run smoke:socket
```


## What's implemented vs stubbed

Implemented:
- Mobile: ShopOn design (hot pink/white, logo/icon/splash, theme tokens),
  bottom-tab navigation (Home live-shows list with category tiles, Explore
  feed/shop, Sell, Cart, Account with Help & Legal + sign out), sign-in
  screen with email/password login+register, quick-switch demo accounts
  (real demo logins in real mode) and a persisted backend-endpoint
  setting, live room screen, product detail, cart. Working local
  interactions — like/save toggles, shop search + category filter,
  add-to-cart with quantity controls and totals, placing bids in the live
  room against a countdown (with anti-sniping extension), live chat input,
  simulated rival bids.
- Live video: LiveKit token endpoint (`POST /shows/:id/livekit-token`,
  host = publish, viewer = subscribe-only, 2h TTL, room `show_<id>` stored
  on the show); mobile live room connects with `LiveKitRoom`, renders the
  host track behind the chat/bidding overlay, host mute/camera/flip
  controls, Sell creates+starts a show via the API in non-mock mode, and
  every failure path falls back to a demo-mode placeholder. Needs LiveKit
  keys + a dev build to see real video (see above).
- Real-time room: Socket.IO gateway with payload validation, chat rate
  limiting, persisted chat + recent-history on join, real per-room viewer
  counts (join/leave/disconnect), server-authoritative bids with
  `bid_placed`/`auction_extended`/`bid_rejected`, and `show_state`
  snapshots on join/reconnect. REST bids, product pins, and new auctions
  broadcast to the room too (shared `RealtimeEventsService`).
  `GET /shows/:id/auction` exposes the active auction + pinned product.
  Mobile live room uses all of it in non-mock mode (connection indicator,
  outbid/rejected notices, server-synced countdown); mock mode keeps the
  simulated demo. Two-client smoke test: `npm run smoke:socket` (above).
- Buyer/Seller accounts: `accountType` enum + Buyer/Seller login selector
  (403 on wrong-tab login), seller registration with shop profile,
  seller-only endpoint guard, become-a-seller upgrade (API + app, mock
  mode local), role badges, role-based landing (Seller → dashboard,
  Buyer → Home), ShopOn banner + "Every Win Matters" tagline.
- Seller dashboard: `GET /seller/dashboard` aggregates (revenue
  today/7d/30d + trend + daily series, orders, top products, shows,
  auction stats, followers); Sell-tab dashboard UI with KPI cards,
  7D/30D gradient bar chart, quick actions, payouts estimate card, top
  products, recent orders; rich mock data + seeded demo data.
- Auth: email/password register/login, bcrypt password hashing, JWT
  access (15m) + rotating hashed refresh tokens (30d, reuse revokes all
  sessions), logout revocation, guarded write endpoints with ownership
  checks, JWT identity for Socket.IO (viewer-only when signed out) and
  LiveKit tokens, mobile secure-store session + auto-refresh. See
  "Auth (JWT)" above.
- Discovery wiring: `GET /categories`, `GET /shows/live` (+
  `GET /shows?status=`), `GET /feed` (mixed live/video/product, cursor
  pagination), `GET /products` search/filter/sort/pagination,
  `GET /search` combined results — all public, clean DTOs with seller
  summaries, real viewer counts, pinned product + active auction.
  Home/Explore/product-detail consume them in real mode with
  pull-to-refresh, load-more, and loading/error/empty states; mock mode
  mirrors the shapes. Seed catalog: 5 sellers, 16+ products, live +
  scheduled shows with auctions, shoppable videos.
- Auction closing & winner orders: 3s closing sweep
  (`@nestjs/schedule`), seller hammer (`POST /auctions/:id/close`),
  show-end closes live auctions; row-locked conditional close +
  unique `Order.auctionId` (idempotent, one winner order ever);
  winner order `PENDING_PAYMENT` (+₹49 shipping) with pending payment
  placeholder, guarded stock decrement, winner/seller notifications,
  `auction_ended` broadcast + `lastEndedAuction` for late joiners.
  Mobile: "Closing…" state, You-won banner with View order / Pay now
  stub, host hammer button, Orders + Notifications screens (bell badge,
  mark-read), mock mirrors. See "Auction closing & winner orders".
- API: health check; products list/detail/create; shows
  create/list-live/start/end/pin-product; auctions create/detail/close
  and a server-authoritative bidding service (transaction + row lock,
  minimum increment, anti-sniping extension, idempotency keys); orders
  create/list/detail (purchases + sales, own only); notifications
  list/mark-read/mark-all-read (own only).
- Prisma schema for the full data model (users, seller profiles, products,
  videos, live shows, show products, auctions, bids, orders, order items,
  payments, chat messages, follows, likes, saves, notifications, addresses,
  refresh tokens).
- Docker Compose for Postgres + Redis; `.env.example` for both apps.

Stubbed / TODO (marked in code):
- Auth polish: OTP provider is still a stub (codes in memory, no
  SMS/email sent; verify does issue JWTs). No password reset, email
  verification, or login rate limiting yet. Help & Legal rows are
  placeholders; Render endpoint is a placeholder constant to replace
  after deploying the API.
- Live video polish: no recording/egress, no LiveKit reconnect token
  refresh (tokens last 2h). Socket/REST CORS is open (`*`) for LAN dev —
  restrict origins before production.
- Payments: checkout creates an order with a pending payment record; no
  Razorpay/Stripe integration or webhook handling yet. Dashboard payouts
  card is an estimate (90% of 30-day revenue) until then; quick actions
  Add product / Schedule show are placeholders.
- Auction closing at scale: the sweep is a 3s DB poll (safe across
  instances thanks to row locks + unique winner order); a Redis-backed
  delayed-job queue is the planned upgrade. Winners aren't auto-charged
  yet — orders sit at PENDING_PAYMENT until payments land.
- Feed ranking is simple scoring (live first, recency/engagement), search
  is SQL `contains` (no search index), and like/save/follow are local
  only. Push notifications, image/video upload and transcoding, and
  moderation tooling: not started. Account screen still reads local
  identity/settings.

## Notes

- Money is stored as integer minor units (paise) everywhere — never floats.
- The API is a modular monolith on purpose: modules have clear boundaries so
  they can be split into services later if scale demands it.
- Never commit real `.env` files or secrets; only `.env.example` is tracked.
=======
# app
a live-shopping app combining Whatnot-style live auctions with TikTok Shop-style short-video product feeds.
>>>>>>> ba1b54e5170fc917a81aee8cd5ba259c413df8c7
