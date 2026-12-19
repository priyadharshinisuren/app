// ShopOn design tokens — from the ShopOn logo / reference screenshots:
// hot-pink primary, white background, near-black text, rounded cards.
export const colors = {
  primary: '#f4005f', // ShopOn hot pink
  primaryDark: '#d1004f',
  primarySoft: '#ffe3ee', // pale pink for pills / selected tiles
  gradientStart: '#ff2e63',
  gradientEnd: '#f4005f',
  background: '#ffffff',
  surface: '#ffffff',
  surfaceMuted: '#f6f6f8',
  border: '#ececf1',
  text: '#14101c', // near-black (logo "Shop")
  textMuted: '#6b7280',
  textFaint: '#9ca3af',
  black: '#111014', // sign-out button
  success: '#059669',
  live: '#f4005f',
  // Dark stage used behind live video / feed cards (video surfaces stay dark).
  stage: '#14101c',
  stageSurface: 'rgba(20,16,28,0.55)',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

/** Pink gradient pair for primary CTAs (use with a gradient component or as
 *  start/end colors; plain views fall back to colors.primary). */
export const primaryGradient = [colors.gradientStart, colors.gradientEnd] as const;
