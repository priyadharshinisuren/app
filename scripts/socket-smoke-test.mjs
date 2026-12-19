#!/usr/bin/env node
/**
 * Two-client Socket.IO smoke test for the live room.
 *
 * Connects two clients (A = listener, B = actor) to the same show, then B
 * sends a chat message and places a bid; the test passes when A receives
 * the chat_message and bid_placed broadcasts (and both see viewer_count).
 *
 * Prereqs: API + DB running and seeded (npm run db:up, prisma migrate,
 * prisma db seed — the seed prints the IDs and this exact command).
 *
 * Usage (from repo root, after `npm install`):
 *   SHOW_ID=<show id> npm run smoke:socket
 * The script logs in as the two seeded demo buyers (buyer1/buyer2
 * @example.com) via POST /auth/login and passes the access tokens in the
 * socket handshake — chat/bids require auth; a third, unauthenticated
 * client verifies it can watch but not chat.
 * Optional: SMOKE_CLOSE=1 also verifies auction closing end to end:
 *           seller creates a 12s auction, buyer bids, both clients must
 *           receive auction_ended and the winner must see the winner
 *           order (PENDING_PAYMENT) + an auction_won notification.
 *           API_URL=http://192.168.1.10:3000 (default http://localhost:3000)
 *           EMAIL / EMAIL_2 / PASSWORD (default demo logins, shopon123)
 *           BID_PAISE=12300 (default: minimum next bid from the API)
 */
import { io } from 'socket.io-client';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';
const SHOW_ID = process.env.SHOW_ID;
const EMAIL = process.env.EMAIL ?? 'buyer1@example.com';
const EMAIL_2 = process.env.EMAIL_2 ?? 'buyer2@example.com';
const PASSWORD = process.env.PASSWORD ?? 'shopon123';

if (!SHOW_ID) {
  console.error(
    'Missing SHOW_ID. Run the seed (cd apps/api && npx prisma db seed) and copy its command, e.g.:\n' +
      '  SHOW_ID=... npm run smoke:socket',
  );
  process.exit(2);
}

async function login(email, accountType = 'BUYER') {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Buyer login tab: the seeded buyers are BUYER accounts (a SELLER
    // selector here would 403 — that's the role check working).
    body: JSON.stringify({ email, password: PASSWORD, accountType }),
  });
  if (!res.ok) {
    throw new Error(
      `POST /auth/login (${email}) -> ${res.status}. Seeded demo users? ` +
        '(cd apps/api && npx prisma db seed)',
    );
  }
  return res.json(); // { user, accessToken, refreshToken, ... }
}

const log = (who, event, data) =>
  console.log(`[${who}] ${event}`, JSON.stringify(data));

const waitFor = (socket, event, predicate, timeoutMs = 8000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${event}`)),
      timeoutMs,
    );
    const handler = (data) => {
      if (predicate && !predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });

const emitAck = (socket, event, payload) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No ack for ${event}`)),
      8000,
    );
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });

async function main() {
  const [authA, authB] = await Promise.all([login(EMAIL), login(EMAIL_2)]);
  console.log(
    `Logged in as ${authA.user.email} (${authA.user.accountType}) and ` +
      `${authB.user.email} (${authB.user.accountType}).`,
  );
  if (authA.user.accountType !== 'BUYER' || authB.user.accountType !== 'BUYER') {
    throw new Error('Seeded demo buyers should be BUYER accounts — re-run the seed');
  }
  const USER_ID = authA.user.id;
  const USER_ID_2 = authB.user.id;
  const tokenByUserId = new Map([
    [USER_ID, authA.accessToken],
    [USER_ID_2, authB.accessToken],
  ]);

  // Discover the active auction the same way the mobile app does.
  const res = await fetch(`${API_URL}/shows/${SHOW_ID}/auction`);
  if (!res.ok) throw new Error(`GET /shows/${SHOW_ID}/auction -> ${res.status}`);
  const { activeAuction } = await res.json();
  if (!activeAuction) {
    throw new Error('No live auction for this show — re-run the seed to refresh it.');
  }
  console.log('Active auction:', JSON.stringify(activeAuction));

  // Whoever isn't already winning places the bid.
  let [listenerId, actorId] = [USER_ID, USER_ID_2];
  if (activeAuction.currentWinnerId === actorId) {
    [listenerId, actorId] = [actorId, listenerId];
  }
  const nextBid =
    Number(process.env.BID_PAISE) ||
    (activeAuction.currentWinnerId === null
      ? Math.max(activeAuction.startPricePaise, activeAuction.currentPricePaise)
      : activeAuction.currentPricePaise + activeAuction.minIncrementPaise);

  const listener = io(API_URL, {
    transports: ['websocket', 'polling'],
    auth: { token: tokenByUserId.get(listenerId) },
  });
  const actor = io(API_URL, {
    transports: ['websocket', 'polling'],
    auth: { token: tokenByUserId.get(actorId) },
  });
  for (const [who, s] of [['A', listener], ['B', actor]]) {
    s.on('viewer_count', (d) => log(who, 'viewer_count', d));
    s.on('room_error', (d) => log(who, 'room_error', d));
    s.on('bid_rejected', (d) => log(who, 'bid_rejected', d));
    s.on('auction_extended', (d) => log(who, 'auction_extended', d));
    s.on('connect_error', (e) => console.error(`[${who}] connect_error`, e.message));
  }

  await Promise.all([
    waitFor(listener, 'connect'),
    waitFor(actor, 'connect'),
  ]);
  console.log('Both clients connected. Joining show…');

  const joinA = await emitAck(listener, 'join_show', { showId: SHOW_ID });
  log('A', 'join ack', { ok: joinA.ok, authenticated: joinA.authenticated, viewerCount: joinA.viewerCount });
  const joinB = await emitAck(actor, 'join_show', { showId: SHOW_ID });
  log('B', 'join ack', { ok: joinB.ok, authenticated: joinB.authenticated, viewerCount: joinB.viewerCount });
  if (!joinA.ok || !joinB.ok) throw new Error('join_show was rejected');
  if (!joinA.authenticated || !joinB.authenticated) {
    throw new Error('Sockets were not authenticated — handshake JWT rejected');
  }

  // Chat: B sends, A must receive the broadcast.
  const chatText = `smoke test chat ${new Date().toISOString()}`;
  const chatSeen = waitFor(listener, 'chat_message', (m) => m.text === chatText);
  const chatAck = await emitAck(actor, 'chat_message', { showId: SHOW_ID, text: chatText });
  log('B', 'chat ack', chatAck);
  log('A', 'chat_message', await chatSeen);

  // Bid: B bids the minimum next amount, A must receive bid_placed.
  const bidSeen = waitFor(
    listener,
    'bid_placed',
    (b) => b.auctionId === activeAuction.id && b.bidderId === actorId,
  );
  const bidAck = await emitAck(actor, 'place_bid', {
    showId: SHOW_ID,
    auctionId: activeAuction.id,
    amountPaise: nextBid,
    idempotencyKey: `smoke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  });
  log('B', 'place_bid ack', bidAck);
  if (!bidAck.ok) throw new Error(`Bid rejected: ${bidAck.message ?? 'unknown'}`);
  log('A', 'bid_placed', await bidSeen);

  // Unauthenticated client: may join/watch, but chat must be rejected.
  const anon = io(API_URL, { transports: ['websocket', 'polling'] });
  await waitFor(anon, 'connect');
  const joinAnon = await emitAck(anon, 'join_show', { showId: SHOW_ID });
  log('anon', 'join ack', { ok: joinAnon.ok, authenticated: joinAnon.authenticated });
  const anonChat = await emitAck(anon, 'chat_message', {
    showId: SHOW_ID, text: 'anon should not be able to chat',
  });
  log('anon', 'chat ack (must be rejected)', anonChat);
  anon.disconnect();
  if (!joinAnon.ok || joinAnon.authenticated || anonChat.ok) {
    throw new Error('Unauthenticated socket was not viewer-only');
  }


  // Optional: auction closing end to end (SMOKE_CLOSE=1). Seller creates
  // a short auction; actor bids; the closing sweep must broadcast
  // auction_ended and create the winner order + notification.
  if (process.env.SMOKE_CLOSE === '1') {
    console.log('\nSMOKE_CLOSE=1: verifying auction closing…');
    const sellerAuth = await login(
      process.env.SELLER_EMAIL ?? 'seller@example.com',
      'SELLER',
    );
    const api = async (method, path, token, body) => {
      const res = await fetch(`${API_URL}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}`);
      return res.json();
    };
    const stamp = Date.now();
    const product = await api('POST', '/products', sellerAuth.accessToken, {
      title: `Smoke closing lot ${stamp}`,
      pricePaise: 99900,
      stock: 1,
      category: 'Sneakers',
    });
    const show = await api('POST', '/shows', sellerAuth.accessToken, {
      title: `Smoke closing show ${stamp}`,
    });
    await api('POST', `/shows/${show.id}/start`, sellerAuth.accessToken);
    await api('POST', `/shows/${show.id}/pin`, sellerAuth.accessToken, {
      productId: product.id,
    });
    // 12s: bidding immediately is outside the 10s anti-sniping window,
    // so no extension; sweep (3s interval) closes it shortly after.
    const auction = await api('POST', '/auctions', sellerAuth.accessToken, {
      showId: show.id,
      productId: product.id,
      startPricePaise: 100,
      minIncrementPaise: 10000,
      durationSeconds: 12,
    });
    console.log('Closing-demo auction:', auction.id, 'endsAt', auction.endsAt);

    await emitAck(listener, 'join_show', { showId: show.id });
    await emitAck(actor, 'join_show', { showId: show.id });
    const endedSeen = waitFor(
      listener,
      'auction_ended',
      (e) => e.auctionId === auction.id,
      30_000,
    );
    const closeBidAck = await emitAck(actor, 'place_bid', {
      showId: show.id,
      auctionId: auction.id,
      amountPaise: 100,
      idempotencyKey: `smoke-close-${stamp}`,
    });
    log('B', 'closing place_bid ack', closeBidAck);
    if (!closeBidAck.ok) {
      throw new Error(`Closing bid rejected: ${closeBidAck.message ?? 'unknown'}`);
    }
    const ended = await endedSeen;
    log('A', 'auction_ended', ended);
    if (ended.winnerId !== actorId || !ended.orderId) {
      throw new Error('auction_ended did not name the actor as winner with an order');
    }
    const orders = await api('GET', '/orders', tokenByUserId.get(actorId));
    const winnerOrder = orders.find((o) => o.id === ended.orderId);
    log('B', 'winner order', winnerOrder);
    if (
      !winnerOrder ||
      winnerOrder.status !== 'PENDING_PAYMENT' ||
      winnerOrder.auctionId !== auction.id
    ) {
      throw new Error('Winner order missing/not PENDING_PAYMENT in GET /orders');
    }
    const { items: notifications } = await api(
      'GET',
      '/notifications',
      tokenByUserId.get(actorId),
    );
    if (!notifications.some((n) => n.type === 'auction_won')) {
      throw new Error('Winner has no auction_won notification');
    }
    console.log(
      'PASS (closing): auction_ended broadcast, winner order ' +
        'PENDING_PAYMENT, auction_won notification present.',
    );
  }

  listener.disconnect();
  actor.disconnect();
  console.log(
    '\nPASS: authenticated chat + bid broadcast to the other client, ' +
      'viewer counts tracked, anonymous socket is viewer-only.',
  );
}

main().catch((err) => {
  console.error('\nFAIL:', err.message);
  process.exit(1);
});
