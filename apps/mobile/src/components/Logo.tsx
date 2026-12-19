import { Image, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

/** ShopOn wordmark: logo image, or text fallback ("Shop" black + "On" pink). */
export function Logo({ width = 150 }: { width?: number }) {
  return (
    <Image
      source={require('../../assets/shopon-logo.png')}
      style={{ width, height: width * 0.325 }}
      resizeMode="contain"
      accessibilityLabel="ShopOn"
    />
  );
}

export function LogoText({ size = 26 }: { size?: number }) {
  return (
    <View style={styles.row}>
      <Image
        source={require('../../assets/icon.png')}
        style={{ width: size, height: size, borderRadius: size * 0.28 }}
      />
      <Text style={[styles.word, { fontSize: size }]}>
        Shop<Text style={{ color: colors.primary }}>On</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  word: { fontWeight: '900', color: colors.text, letterSpacing: -0.5 },
});
