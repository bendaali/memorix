import { useColorScheme } from 'react-native';
import type { ThemeMode } from './types/memorix';

export interface AppTheme {
  isDark: boolean;
  canvas: string;
  surface: string;
  card: string;
  elevated: string;
  inputBg: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  brandViolet: string;
  brandVioletHover: string;
  brandLilac: string;
  brandAccentText: string;
  brandTintBg: string;
  citationPillBg: string;
  citationPillText: string;
  citationHighlightBg: string;
  citationHighlightText: string;
  emerald: string;
  emeraldBg: string;
  emeraldText: string;
  amber: string;
  amberBg: string;
  amberBorder: string;
  amberText: string;
  red: string;
  redBg: string;
  redBorder: string;
  redText: string;
  blue: string;
  navBg: string;
}

export const DARK_THEME: AppTheme = {
  isDark: true,
  canvas: '#0B1020',
  surface: '#0F172A',
  card: '#161D31',
  elevated: '#1E293B',
  inputBg: '#0F172A',
  border: '#1E293B',
  borderSubtle: '#1E293B',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  brandViolet: '#6D28D9',
  brandVioletHover: '#7C3AED',
  brandLilac: '#A78BFA',
  brandAccentText: '#A78BFA',
  brandTintBg: 'rgba(109, 40, 217, 0.16)',
  citationPillBg: '#3B2A72',
  citationPillText: '#EDE9FE',
  citationHighlightBg: '#2E1065',
  citationHighlightText: '#EDE9FE',
  emerald: '#10B981',
  emeraldBg: '#052E16',
  emeraldText: '#6EE7B7',
  amber: '#F59E0B',
  amberBg: '#3A2A0A',
  amberBorder: '#D97706',
  amberText: '#FEF3C7',
  red: '#EF4444',
  redBg: '#3F1212',
  redBorder: '#991B1B',
  redText: '#FECACA',
  blue: '#2563EB',
  navBg: 'rgba(22, 29, 49, 0.96)',
};

export const LIGHT_THEME: AppTheme = {
  isDark: false,
  canvas: '#F8FAFC',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  elevated: '#F1F5F9',
  inputBg: '#F8FAFC',
  border: '#E2E8F0',
  borderSubtle: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  brandViolet: '#6D28D9',
  brandVioletHover: '#7C3AED',
  brandLilac: '#A78BFA',
  brandAccentText: '#6D28D9',
  brandTintBg: 'rgba(109, 40, 217, 0.10)',
  citationPillBg: '#EDE9FE',
  citationPillText: '#4C1D95',
  citationHighlightBg: '#F5F3FF',
  citationHighlightText: '#2E1065',
  emerald: '#10B981',
  emeraldBg: '#ECFDF5',
  emeraldText: '#047857',
  amber: '#F59E0B',
  amberBg: '#FFFBEB',
  amberBorder: '#FBBF24',
  amberText: '#78350F',
  red: '#EF4444',
  redBg: '#FEF2F2',
  redBorder: '#FECACA',
  redText: '#B91C1C',
  blue: '#2563EB',
  navBg: 'rgba(255, 255, 255, 0.96)',
};

export function useAppTheme(preference: ThemeMode = 'dark'): AppTheme {
  const systemScheme = useColorScheme();
  if (preference === 'light') return LIGHT_THEME;
  if (preference === 'dark') return DARK_THEME;
  return systemScheme === 'light' ? LIGHT_THEME : DARK_THEME;
}
