import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, USE_MOCKS, type LiveKitTokenResponse } from '../lib/api';

// Live video stage for the live room.
//
// Real path: fetch a token from POST /shows/:id/livekit-token, connect with
// LiveKitRoom, render the host's camera track full-bleed behind the overlay
// (chat / pinned product / bidding, passed as children). Host publishes
// camera+mic and gets mute/camera/flip controls; viewers subscribe only.
//
// Fallback path (never crash): mock mode, token fetch failure (incl. the
// API's 503 when LiveKit env vars are unset), or the native module being
// unavailable (Expo Go) all render the placeholder stage with a
// "Live video not configured — demo mode" badge.
//
// The native SDK is loaded with a guarded require so importing this file
// doesn't explode where the native module is missing. Honest limitation:
// Metro still bundles the JS, and in Expo Go the require may succeed while
// WebRTC calls fail — that's why every native call below is wrapped and any
// failure drops back to demo mode. For real video use a dev build
// (npx expo run:ios / run:android, or an EAS dev build); LiveKit does not
// work in Expo Go.

declare const require: (name: string) => any;

type LiveKitModule = any;

function loadLiveKit(): LiveKitModule | null {
  // @livekit/react-native is native-only; never require it on web
  // (the stage shows the demo/fallback placeholder there instead).
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lk = require('@livekit/react-native');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const client = require('livekit-client');
    if (!lk?.LiveKitRoom || !client?.Track) return null;
    lk.registerGlobals();
    return { ...lk, Track: client.Track };
  } catch {
    return null;
  }
}

// Loaded once, lazily on first render of a live room (not at app start).
let liveKitCache: LiveKitModule | null | undefined;
function getLiveKit(): LiveKitModule | null {
  if (liveKitCache === undefined) liveKitCache = loadLiveKit();
  return liveKitCache;
}

type StageState =
  | { kind: 'demo'; reason: string }
  | { kind: 'connecting' }
  | { kind: 'live'; session: LiveKitTokenResponse };

interface Props {
  showId: string;
  /** Placeholder background colour (product colour in demo mode). */
  backgroundColor: string;
  /** Overlay UI (LIVE badge, pinned product, …) rendered above the video. */
  children?: ReactNode;
}

export default function LiveVideoStage({
  showId,
  backgroundColor,
  children,
}: Props) {
  const [state, setState] = useState<StageState>(
    USE_MOCKS
      ? { kind: 'demo', reason: 'mock mode (EXPO_PUBLIC_USE_MOCKS=true)' }
      : { kind: 'connecting' },
  );

  useEffect(() => {
    if (USE_MOCKS) return;
    let cancelled = false;
    api
      .getLiveKitToken(showId)
      .then((session) => {
        if (cancelled) return;
        if (!getLiveKit()) {
          setState({
            kind: 'demo',
            reason:
              Platform.OS === 'web'
                ? 'live video runs in the mobile app — web shows demo mode'
                : 'native LiveKit module unavailable — use a dev build, not Expo Go',
          });
          return;
        }
        setState({ kind: 'live', session });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          kind: 'demo',
          reason: err instanceof Error ? err.message : 'token fetch failed',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [showId]);

  return (
    <View style={[styles.stage, { backgroundColor }]}>
      {state.kind === 'live' ? (
        <LiveRoomVideo
          session={state.session}
          onError={(message) =>
            setState({ kind: 'demo', reason: message })
          }
        />
      ) : (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderText}>
            {state.kind === 'connecting'
              ? 'Connecting to live video…'
              : 'Live video not configured — demo mode'}
          </Text>
          {state.kind === 'demo' ? (
            <Text style={styles.placeholderReason} numberOfLines={2}>
              {state.reason}
            </Text>
          ) : null}
        </View>
      )}
      <View style={styles.overlay} pointerEvents="box-none">
        {children}
      </View>
    </View>
  );
}

function LiveRoomVideo({
  session,
  onError,
}: {
  session: LiveKitTokenResponse;
  onError: (message: string) => void;
}) {
  const lk = getLiveKit();
  const isHost = session.role === 'host';

  // Audio session must be started before joining (LiveKit RN requirement).
  useEffect(() => {
    let stopped = false;
    lk?.AudioSession?.startAudioSession?.().catch(() => {
      if (!stopped) onError('Could not start the audio session');
    });
    return () => {
      stopped = true;
      lk?.AudioSession?.stopAudioSession?.().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!lk) return null;
  const { LiveKitRoom } = lk;

  return (
    <LiveKitRoom
      serverUrl={session.url}
      token={session.token}
      connect
      audio={isHost}
      video={isHost}
      options={{ adaptiveStream: { pixelDensity: 'screen' } }}
      onError={(err: Error) => onError(err?.message ?? 'LiveKit error')}
      onDisconnected={() => onError('Disconnected from live video')}
    >
      <HostVideoTrack lk={lk} isHost={isHost} />
      {isHost ? <HostControls lk={lk} /> : null}
    </LiveKitRoom>
  );
}

function HostVideoTrack({ lk, isHost }: { lk: LiveKitModule; isHost: boolean }) {
  const { useTracks, VideoTrack, isTrackReference, Track } = lk;
  // onlySubscribed:false so the host also sees their own local preview.
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const refs = tracks.filter(
    (t: any) => isTrackReference(t) && t.publication?.track,
  );
  // Host watches their own preview; viewers watch the (remote) host.
  const trackRef =
    refs.find((t: any) => t.participant.isLocal === isHost) ?? refs[0];

  if (!trackRef) {
    return (
      <View style={styles.placeholder}>
        <Text style={styles.placeholderText}>
          {isHost ? 'Starting your camera…' : 'Waiting for the host’s video…'}
        </Text>
      </View>
    );
  }
  return (
    <VideoTrack
      trackRef={trackRef}
      style={StyleSheet.absoluteFill}
      objectFit="cover"
      mirror={isHost && trackRef.participant.isLocal}
    />
  );
}

function HostControls({ lk }: { lk: LiveKitModule }) {
  const { useLocalParticipant, Track } = lk;
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } =
    useLocalParticipant();
  const [facing, setFacing] = useState<'user' | 'environment'>('user');

  const toggleMic = () =>
    localParticipant
      ?.setMicrophoneEnabled(!isMicrophoneEnabled)
      .catch(() => undefined);
  const toggleCamera = () =>
    localParticipant
      ?.setCameraEnabled(!isCameraEnabled)
      .catch(() => undefined);
  const flipCamera = async () => {
    const next = facing === 'user' ? 'environment' : 'user';
    try {
      const publication = localParticipant?.getTrackPublication(
        Track.Source.Camera,
      );
      await publication?.videoTrack?.restartTrack({ facingMode: next });
      setFacing(next);
    } catch {
      // Flip is best-effort (e.g. single-camera devices); ignore failures.
    }
  };

  return (
    <View style={styles.hostControls}>
      <Pressable style={styles.controlBtn} onPress={toggleMic}>
        <Text style={styles.controlText}>
          {isMicrophoneEnabled ? 'Mute' : 'Unmute'}
        </Text>
      </Pressable>
      <Pressable style={styles.controlBtn} onPress={toggleCamera}>
        <Text style={styles.controlText}>
          {isCameraEnabled ? 'Camera off' : 'Camera on'}
        </Text>
      </Pressable>
      <Pressable style={styles.controlBtn} onPress={flipCamera}>
        <Text style={styles.controlText}>Flip</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { height: 300, overflow: 'hidden' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    padding: 14,
    justifyContent: 'space-between',
  },
  placeholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  placeholderText: {
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '700',
    textAlign: 'center',
  },
  placeholderReason: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 6,
  },
  hostControls: {
    position: 'absolute',
    right: 12,
    bottom: 92, // above the pinned-product card in the overlay
    flexDirection: 'row',
    gap: 8,
    zIndex: 2,
  },
  controlBtn: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  controlText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
