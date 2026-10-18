/**
 * Comfort Chauffeurs Mobile Design System Tokens
 * Conforms with Section 4 of Comfort_Chauffeurs_Mobile_App_Development_Prompt.txt
 */

export const colors = {
  // Brand Foundation
  gold: '#D7B65D',
  goldHover: '#C5A44E',
  goldLight: '#EAD79B',
  goldDark: '#A68632',
  goldMuted: '#A68632',
  goldBorder: 'rgba(215, 182, 93, 0.35)',
  goldGlow: 'rgba(215, 182, 93, 0.12)',
  charcoal: '#0C1014', // Deep obsidian luxury background
  charcoalCard: '#131920', // Refined dark luxury card surface
  charcoalSurface: '#1B232C', // Elevated interactive surface
  charcoalBorder: 'rgba(255, 255, 255, 0.08)', // Delicate translucent border
  charcoalMuted: '#3A4754',

  // Light theme / surfaces
  white: '#FFFFFF',
  textPrimary: '#FFFFFF',
  lightSurface: '#F5F5F5',
  lightBorder: '#E0E0E0',
  subduedGray: '#9E9E9E',
  textSecondary: '#9EABB8', // Clean warm silver
  textMuted: '#6B7A8A',

  // Semantic
  success: '#2E7D32',
  successLight: '#E8F5E9',
  warning: '#ED6C02',
  warningLight: '#FFF3E0',
  danger: '#D32F2F',
  dangerLight: '#FFEBEE',
  error: '#D32F2F',
  info: '#0288D1',
  infoLight: '#E1F5FE',

  // Overlay
  scrim: 'rgba(5, 7, 10, 0.85)'
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  gutter: 16
} as const;

export const typography = {
  fontFamily: {
    serif: 'Taviraj',
    sans: 'Mulish',
    fallbackSerif: 'Georgia',
    fallbackSans: 'System'
  },
  fontSize: {
    xs: 12,
    sm: 14,
    body: 16,
    subheading: 18,
    headingCompact: 22,
    screenTitle: 28,
    heroTitle: 34
  },
  lineHeight: {
    xs: 16,
    sm: 20,
    body: 24,
    subheading: 26,
    headingCompact: 30,
    screenTitle: 36,
    heroTitle: 42
  },
  fontWeight: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700'
  }
} as const;

export const layout = {
  minTouchTarget: 48,
  buttonBorderRadius: 4, // Restrained luxury square character with subtle ergonomic bevel
  inputBorderRadius: 4,
  cardBorderRadius: 8,
  badgeBorderRadius: 4,
  modalBorderRadius: 12
} as const;

export const shadows = {
  luxury: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  subtle: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  }
} as const;
