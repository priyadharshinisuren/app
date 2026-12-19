import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FeedList } from '../../src/components/FeedList';
import { ShopGrid } from '../../src/components/ShopGrid';
import { colors, radius } from '../../src/theme';

// Explore: short-video/live feed + shop grid behind a segment toggle.
// Home search routes here with ?segment=shop&q=… .
export default function Explore() {
  const params = useLocalSearchParams<{ segment?: string; q?: string }>();
  const [segment, setSegment] = useState<'feed' | 'shop'>('feed');
  useEffect(() => {
    if (params.segment === 'shop' || params.segment === 'feed') {
      setSegment(params.segment);
    }
  }, [params.segment, params.q]);
  return (
    <View style={styles.container}>
      <View style={styles.segmentRow}>
        {(
          [
            { id: 'feed', label: 'Feed' },
            { id: 'shop', label: 'Shop' },
          ] as const
        ).map((s) => (
          <Pressable
            key={s.id}
            onPress={() => setSegment(s.id)}
            style={[styles.segment, segment === s.id && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === s.id && styles.segmentTextActive,
              ]}
            >
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {segment === 'feed' ? (
        <FeedList />
      ) : (
        // Keyed by the incoming query so a new Home search re-runs.
        <ShopGrid key={params.q ?? ''} initialQuery={params.q ?? ''} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingTop: 8 },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontWeight: '700' },
  segmentTextActive: { color: '#fff' },
});
