import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import LiveVideoStage from '../../src/components/LiveVideoStage';
import { mockChat, products } from '../../src/data/mock';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useSettings } from '../../src/lib/settings';
import {
  createShowSocket,
  joinShow,
  newIdempotencyKey,
  type ActiveAuction,
  type AuctionEnded,
  type PinnedProduct,
  type ShowSocket,
  type ShowState,
} from '../../src/lib/socket';
import { useCart } from '../../src/store/cart';
import { formatINR, type Product } from '../../src/types';

// Live room, two modes:
// - Mock mode (EXPO_PUBLIC_USE_MOCKS=true, default): locally simulated
//   auction + chat, exactly the standalone demo. No network.
// - Real mode: Socket.IO room `show:{id}` on the API. Chat and bids go over
//   the socket, the server is authoritative for price/winner/countdown
//   (endsAt + anti-sniping extensions), and REST GET /shows/:id/auction
//   seeds state before/without the socket. Identity is the JWT from the
//   socket handshake: signed-out viewers can watch, chat/bids need sign-in.
// Closing: the server closes auctions (sweep/hammer/show end) and emits
// auction_ended with the winner + order id. At zero the client only shows
// "Closing…" — it never declares a winner itself in real mode.
// Video: LiveVideoStage connects to LiveKit (host publishes, viewers
// subscribe) and falls back to a demo placeholder when LiveKit isn't
// configured / mock mode is on. See src/components/LiveVideoStage.tsx.

const MIN_INCREMENT_PAISE = 10000; // ₹100 (mock mode; real mode uses server value)
const ANTI_SNIPING_WINDOW_S = 10;

interface ChatLine { id: string; user: string; text: string }
type Connection = 'mock' | 'connecting' | 'live' | 'reconnecting';

const shortId = (id: string) => (id.length > 10 ? `${id.slice(0, 6)}…` : id);
const formatClock = (totalSeconds: number) => {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

export default function LiveRoom() {
  const router = useRouter();
  const { id, role } = useLocalSearchParams<{ id: string; role?: string }>();
  const mockProduct = products[0];
  const CURRENT_USER_ID = useSettings((s) => s.currentUserId);
  const add = useCart((s) => s.add);

  const [currentBidPaise, setCurrentBidPaise] = useState(100); // starts at ₹1
  const [leader, setLeader] = useState<string>('—');
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [ended, setEnded] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>(USE_MOCKS ? mockChat : []);
  const [draft, setDraft] = useState('');
  const chatSeq = useRef(100);
  const chatListRef = useRef<FlatList<ChatLine>>(null);

  // Real-mode state (unused in mock mode).
  const [connection, setConnection] = useState<Connection>(
    USE_MOCKS ? 'mock' : 'connecting',
  );
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [auctionId, setAuctionId] = useState<string | null>(null);
  const [startPricePaise, setStartPricePaise] = useState(100);
  const [minIncrementPaise, setMinIncrementPaise] = useState(MIN_INCREMENT_PAISE);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [pinned, setPinned] = useState<PinnedProduct | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Server-confirmed close result (auction_ended / lastEndedAuction).
  const [endedInfo, setEndedInfo] = useState<AuctionEnded | null>(null);
  // Countdown hit zero in real mode; waiting for auction_ended.
  const [closing, setClosing] = useState(false);
  const [hammering, setHammering] = useState(false);
  const [bidding, setBidding] = useState(false);
  const socketRef = useRef<ShowSocket | null>(null);
  const endsAtMsRef = useRef<number | null>(null);
  const clockOffsetMsRef = useRef(0); // serverNow - deviceNow
  const prevWinnerRef = useRef<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 5000);
  }, []);

  const applyAuction = useCallback(
    (auction: ActiveAuction, serverNowIso?: string) => {
      if (serverNowIso) {
        clockOffsetMsRef.current = Date.parse(serverNowIso) - Date.now();
      }
      setAuctionId(auction.id);
      setStartPricePaise(auction.startPricePaise);
      setMinIncrementPaise(auction.minIncrementPaise);
      setCurrentBidPaise(auction.currentPricePaise);
      setWinnerId(auction.currentWinnerId);
      setLeader(
        auction.currentWinnerId === null
          ? '—'
          : auction.currentWinnerId === CURRENT_USER_ID
            ? 'you'
            : shortId(auction.currentWinnerId),
      );
      endsAtMsRef.current = Date.parse(auction.endsAt);
      const serverNow = Date.now() + clockOffsetMsRef.current;
      if (auction.status === 'LIVE') {
        setEndedInfo(null);
        setEnded(false);
        setClosing(endsAtMsRef.current <= serverNow);
      } else {
        setEnded(true);
        setClosing(false);
      }
      prevWinnerRef.current = auction.currentWinnerId;
    },
    [CURRENT_USER_ID],
  );

  const applyEnded = useCallback(
    (endedAuction: AuctionEnded) => {
      setEndedInfo(endedAuction);
      setEnded(true);
      setClosing(false);
      setBidding(false);
      setSecondsLeft(0);
      setCurrentBidPaise(endedAuction.finalPricePaise);
      setWinnerId(endedAuction.winnerId);
      setLeader(
        endedAuction.winnerId === null
          ? '—'
          : endedAuction.winnerId === CURRENT_USER_ID
            ? 'you'
            : (endedAuction.winnerName ?? shortId(endedAuction.winnerId)),
      );
      if (endedAuction.winnerId === CURRENT_USER_ID) {
        showNotice('You won! 🎉 Your order is ready — complete payment from Orders.');
      } else if (endedAuction.winnerId) {
        showNotice(
          `Sold to ${endedAuction.winnerName ?? 'a bidder'} for ${formatINR(endedAuction.finalPricePaise)}`,
        );
      } else {
        showNotice('Auction ended — no bids');
      }
    },
    [CURRENT_USER_ID, showNotice],
  );

  const applyShowState = useCallback(
    (state: ShowState) => {
      setViewerCount(state.viewerCount);
      if (state.pinnedProduct) setPinned(state.pinnedProduct);
      if (state.recentChat.length > 0) {
        setChat(
          state.recentChat.map((m) => ({
            id: m.id,
            user: m.userId === CURRENT_USER_ID ? 'you' : m.userName,
            text: m.text,
          })),
        );
      }
      if (state.activeAuction) {
        applyAuction(state.activeAuction, state.serverNow);
      } else if (state.lastEndedAuction) {
        setAuctionId(state.lastEndedAuction.auctionId);
        applyEnded(state.lastEndedAuction);
      } else {
        setAuctionId(null);
        showNotice('No live auction in this show yet');
      }
    },
    [applyAuction, applyEnded, showNotice, CURRENT_USER_ID],
  );

  // --- Mock mode: countdown + simulated rival bids (unchanged demo) ---
  useEffect(() => {
    if (!USE_MOCKS || ended) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setEnded(true);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [ended]);

  useEffect(() => {
    if (!USE_MOCKS || ended) return;
    const t = setInterval(() => {
      if (Math.random() < 0.45) {
        setCurrentBidPaise((b) => b + MIN_INCREMENT_PAISE);
        setLeader(['arjun_22', 'priya.shops', 'rohan.k'][Math.floor(Math.random() * 3)]);
        setSecondsLeft((s) => (s <= ANTI_SNIPING_WINDOW_S ? s + ANTI_SNIPING_WINDOW_S : s));
      }
    }, 4000);
    return () => clearInterval(t);
  }, [ended]);

  // --- Real mode: REST seed + Socket.IO room ---
  useEffect(() => {
    if (USE_MOCKS) return;
    let cancelled = false;

    // Seed auction/pinned state over REST so the room renders even before
    // the socket connects (and if it can't).
    api
      .getShowAuction(id)
      .then((res) => {
        if (cancelled) return;
        if (res.pinnedProduct) setPinned(res.pinnedProduct);
        if (res.activeAuction) applyAuction(res.activeAuction, res.serverNow);
        else if (res.lastEndedAuction) applyEnded(res.lastEndedAuction);
      })
      .catch(() => {
        if (!cancelled) showNotice('Could not load auction — is the API running?');
      });

    const socket = createShowSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnection('live');
      // Re-join + show_state resync on every reconnect.
      joinShow(socket, id, (res) => {
        if (res.ok && res.authenticated === false) {
          showNotice('You are watching as a guest — sign in to chat or bid');
        }
      });
    });
    socket.on('disconnect', () => setConnection('reconnecting'));
    socket.on('connect_error', () => setConnection('reconnecting'));

    socket.on('show_state', applyShowState);
    socket.on('viewer_count', (p) => {
      if (p.showId === id) setViewerCount(p.count);
    });
    socket.on('chat_message', (msg) => {
      if (msg.showId !== id) return;
      setChat((c) =>
        c.some((line) => line.id === msg.id)
          ? c
          : [
              ...c.slice(-50),
              {
                id: msg.id,
                user: msg.userId === CURRENT_USER_ID ? 'you' : msg.userName,
                text: msg.text,
              },
            ],
      );
    });
    socket.on('bid_placed', (bid) => {
      if (bid.showId !== id) return;
      const wasWinning = prevWinnerRef.current === CURRENT_USER_ID;
      applyAuction(
        {
          id: bid.auctionId,
          productId: '',
          startPricePaise: bid.startPricePaise,
          currentPricePaise: bid.currentPricePaise,
          minIncrementPaise: bid.minIncrementPaise,
          currentWinnerId: bid.currentWinnerId,
          status: 'LIVE',
          endsAt: bid.endsAt,
        },
        bid.serverNow,
      );
      if (bid.bidderId === CURRENT_USER_ID) {
        setBidding(false);
        if (bidTimerRef.current) clearTimeout(bidTimerRef.current);
        showNotice("You're winning!");
      } else if (wasWinning) {
        showNotice(`Outbid! Current bid ${formatINR(bid.currentPricePaise)}`);
      }
      if (bid.extended) showNotice('Bid in the final seconds — clock extended +10s');
    });
    socket.on('auction_extended', (p) => {
      if (p.showId !== id) return;
      clockOffsetMsRef.current = Date.parse(p.serverNow) - Date.now();
      endsAtMsRef.current = Date.parse(p.endsAt);
      setEnded(false);
      setClosing(false);
    });
    socket.on('auction_ended', (p) => {
      if (p.showId !== id) return;
      applyEnded(p);
    });
    socket.on('auction_started', (p) => {
      if (p.showId !== id) return;
      applyAuction(p.activeAuction, p.serverNow);
      showNotice('A new auction just started');
    });
    socket.on('product_pinned', (p) => {
      if (p.showId === id) setPinned(p.product);
    });
    socket.on('bid_rejected', (p) => {
      setBidding(false);
      if (bidTimerRef.current) clearTimeout(bidTimerRef.current);
      showNotice(`Bid rejected: ${p.message}`);
    });
    socket.on('room_error', (p) => showNotice(p.message));

    return () => {
      cancelled = true;
      socket.emit('leave_show', { showId: id });
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [id, applyAuction, applyEnded, applyShowState, showNotice, CURRENT_USER_ID]);

  // Real-mode countdown, synced to the server's endsAt (with clock offset).
  useEffect(() => {
    if (USE_MOCKS) return;
    const t = setInterval(() => {
      if (endsAtMsRef.current === null) return;
      const serverNow = Date.now() + clockOffsetMsRef.current;
      const left = Math.max(0, Math.ceil((endsAtMsRef.current - serverNow) / 1000));
      setSecondsLeft(left);
      // Zero != sold: the server sweep confirms via auction_ended.
      if (left <= 0) setClosing(true);
    }, 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    chatListRef.current?.scrollToEnd({ animated: true });
  }, [chat.length]);

  const nextBid = USE_MOCKS
    ? currentBidPaise + MIN_INCREMENT_PAISE
    : winnerId === null
      ? Math.max(startPricePaise, currentBidPaise)
      : currentBidPaise + minIncrementPaise;
  const iAmWinning = !USE_MOCKS && winnerId === CURRENT_USER_ID;
  const bidDisabled =
    ended || closing || bidding || iAmWinning || (!USE_MOCKS && !auctionId);

  const placeBid = () => {
    if (ended || closing) return;
    if (USE_MOCKS) {
      setCurrentBidPaise((b) => b + MIN_INCREMENT_PAISE);
      setLeader('you');
      setSecondsLeft((s) => (s <= ANTI_SNIPING_WINDOW_S ? s + ANTI_SNIPING_WINDOW_S : s));
      return;
    }
    const socket = socketRef.current;
    if (!socket?.connected || !auctionId) {
      showNotice('Not connected yet — wait for the live indicator');
      return;
    }
    setBidding(true);
    socket.emit('place_bid', {
      showId: id,
      auctionId,
      amountPaise: nextBid,
      idempotencyKey: newIdempotencyKey(),
    });
    // Don't spin forever if the server never answers.
    if (bidTimerRef.current) clearTimeout(bidTimerRef.current);
    bidTimerRef.current = setTimeout(() => setBidding(false), 5000);
  };

  // Seller hammer (host): close now via API; auction_ended broadcast
  // updates this room (and every viewer) with the winner + order.
  const hammer = async () => {
    if (USE_MOCKS || !auctionId || hammering) return;
    setHammering(true);
    try {
      await api.closeAuction(auctionId);
      setClosing(true);
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Could not close auction');
    } finally {
      setHammering(false);
    }
  };

  const sendChat = () => {
    const text = draft.trim();
    if (!text) return;
    if (USE_MOCKS) {
      chatSeq.current += 1;
      setChat((c) => [...c.slice(-30), { id: `c${chatSeq.current}`, user: 'you', text }]);
      setDraft('');
      return;
    }
    const socket = socketRef.current;
    if (!socket?.connected) {
      showNotice('Not connected yet — chat will send once live');
      return;
    }
    // Server broadcasts back to the whole room (including us), so don't
    // append locally — that would double the message.
    socket.emit('chat_message', { showId: id, text });
    setDraft('');
  };

  const pinnedProduct: Product = pinned
    ? {
        ...mockProduct,
        id: pinned.id,
        title: pinned.title,
        pricePaise: pinned.pricePaise,
        compareAtPaise: pinned.compareAtPaise ?? undefined,
      }
    : mockProduct;

  const watchingLabel = USE_MOCKS
    ? '1,284 watching'
    : `${viewerCount ?? '–'} watching · ${connection}`;

  return (
    <View style={styles.container}>
      <LiveVideoStage showId={id} backgroundColor={mockProduct.imageColor}>
        <View style={styles.liveBadge}>
          <Text style={styles.liveBadgeText}>
            LIVE · show {id} · {watchingLabel}
            {role === 'host' ? ' · you are hosting' : ''}
          </Text>
        </View>
        <View style={styles.pinned}>
          <Text style={styles.pinnedTitle} numberOfLines={1}>{pinnedProduct.title}</Text>
          <Text style={styles.pinnedPrice}>Buy now {formatINR(pinnedProduct.pricePaise)}</Text>
        </View>
      </LiveVideoStage>

      <View style={styles.auctionBar}>
        <View>
          <Text style={styles.auctionLabel}>
            {ended
              ? endedInfo?.winnerId === CURRENT_USER_ID || leader === 'you'
                ? 'You won! 🎉'
                : !endedInfo?.winnerId && leader === '—'
                  ? 'Auction ended — no bids'
                  : `Sold to ${endedInfo?.winnerName ?? leader} for ${formatINR(endedInfo?.finalPricePaise ?? currentBidPaise)}`
              : closing
                ? 'Closing… waiting for the server'
                : iAmWinning
                  ? "You're winning"
                  : `Current bid · ${leader} leading`}
          </Text>
          <Text style={styles.auctionPrice}>{formatINR(currentBidPaise)}</Text>
        </View>
        <Text style={[styles.timer, secondsLeft <= 10 && !ended && styles.timerHot]}>
          {ended ? 'Ended' : closing ? 'Closing…' : formatClock(secondsLeft)}
        </Text>
      </View>

      {ended && endedInfo?.winnerId === CURRENT_USER_ID ? (
        <View style={styles.wonBanner}>
          <Text style={styles.wonTitle}>
            🎉 You won for {formatINR(endedInfo.finalPricePaise)}!
          </Text>
          <Text style={styles.wonBody}>
            Order created — complete payment to get it shipped. Every Win
            Matters.
          </Text>
          <View style={styles.wonActions}>
            <Pressable
              style={styles.wonBtn}
              onPress={() => router.push('/orders')}
            >
              <Text style={styles.wonBtnText}>View order</Text>
            </Pressable>
            <Pressable
              style={[styles.wonBtn, styles.wonBtnGhost]}
              onPress={() =>
                showNotice('Payments are coming soon — your order is saved as pending payment.')
              }
            >
              <Text style={styles.wonBtnText}>Pay now</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {role === 'host' && !USE_MOCKS && auctionId && !ended ? (
        <Pressable
          style={[styles.hammerBtn, hammering && styles.btnDisabled]}
          onPress={hammer}
          disabled={hammering}
        >
          <Text style={styles.hammerBtnText}>
            {hammering ? 'Closing…' : '🔨 End auction now'}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          style={[styles.bidBtn, bidDisabled && styles.btnDisabled]}
          onPress={placeBid}
          disabled={bidDisabled}
        >
          <Text style={styles.bidBtnText}>
            {bidding
              ? 'Placing bid…'
              : ended
                ? 'Auction ended'
                : closing
                  ? 'Closing…'
                  : iAmWinning
                    ? "You're winning"
                    : `Bid ${formatINR(nextBid)}`}
          </Text>
        </Pressable>
        <Pressable style={styles.buyBtn} onPress={() => add(pinnedProduct)}>
          <Text style={styles.buyBtnText}>Buy now</Text>
        </Pressable>
      </View>

      {notice ? (
        <Pressable style={styles.notice} onPress={() => setNotice(null)}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}

      <FlatList
        ref={chatListRef}
        style={styles.chat}
        data={chat}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => (
          <Text style={styles.chatLine}>
            <Text style={styles.chatUser}>{item.user} </Text>
            {item.text}
          </Text>
        )}
      />
      <View style={styles.chatInputRow}>
        <TextInput
          style={styles.chatInput}
          placeholder="Say something…"
          placeholderTextColor="#9ca3af"
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={sendChat}
          returnKeyType="send"
        />
        <Pressable style={styles.sendBtn} onPress={sendChat}>
          <Text style={styles.sendBtnText}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0b0f' },
  liveBadge: { alignSelf: 'flex-start', backgroundColor: '#f4005f', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  liveBadgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  pinned: { backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, padding: 12 },
  pinnedTitle: { color: '#fff', fontWeight: '700' },
  pinnedPrice: { color: '#fda4af', fontWeight: '700', marginTop: 2 },
  auctionBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12,
  },
  auctionLabel: { color: '#9ca3af', fontSize: 12 },
  auctionPrice: { color: '#fff', fontSize: 24, fontWeight: '800' },
  timer: { color: '#fff', fontSize: 20, fontWeight: '700' },
  timerHot: { color: '#f4005f' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  bidBtn: { flex: 2, backgroundColor: '#f4005f', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  bidBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  buyBtn: { flex: 1, backgroundColor: '#26262e', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buyBtnText: { color: '#fff', fontWeight: '700' },
  btnDisabled: { opacity: 0.4 },
  wonBanner: {
    marginHorizontal: 16, marginBottom: 12, backgroundColor: '#f4005f',
    borderRadius: 14, padding: 14,
  },
  wonTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  wonBody: { color: '#ffe4ec', marginTop: 4, fontSize: 13 },
  wonActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  wonBtn: {
    flex: 1, backgroundColor: '#14101c', borderRadius: 10,
    paddingVertical: 11, alignItems: 'center',
  },
  wonBtnGhost: { backgroundColor: 'rgba(255,255,255,0.22)' },
  wonBtnText: { color: '#fff', fontWeight: '800' },
  hammerBtn: {
    marginHorizontal: 16, marginBottom: 12, backgroundColor: '#26262e',
    borderWidth: 1, borderColor: '#f4005f', borderRadius: 12,
    paddingVertical: 12, alignItems: 'center',
  },
  hammerBtnText: { color: '#fda4af', fontWeight: '800' },
  notice: {
    marginHorizontal: 16, marginTop: 10, backgroundColor: '#26262e',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
  },
  noticeText: { color: '#fda4af', fontSize: 13, fontWeight: '600' },
  chat: { flex: 1, paddingHorizontal: 16, marginTop: 12 },
  chatLine: { color: '#e5e7eb', marginBottom: 6 },
  chatUser: { color: '#fda4af', fontWeight: '700' },
  chatInputRow: { flexDirection: 'row', gap: 8, padding: 12 },
  chatInput: { flex: 1, backgroundColor: '#1c1c22', color: '#fff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  sendBtn: { backgroundColor: '#26262e', borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  sendBtnText: { color: '#fff', fontWeight: '700' },
});
