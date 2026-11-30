import React, { useState } from 'react';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export const STUDY_NIGHT_THEME = {
  background: '#0F172A',
  surface: '#1E293B',
  primary: '#6D28D9',
  lilac: '#A78BFA',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
  text: '#F8FAFC',
  muted: '#94A3B8',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<'Accueil' | 'Cours' | 'Assistant' | 'Progression'>('Accueil');

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>Memorix</Text>
        <Text style={styles.subtitle}>Study Night · Mobile Client</Text>
      </View>

      <View style={styles.heroCard}>
        <Text style={styles.heroLabel}>Maîtrise globale</Text>
        <Text style={styles.heroScore}>78%</Text>
      </View>

      <View style={styles.tabBar}>
        {(['Accueil', 'Cours', 'Assistant', 'Progression'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={styles.tabButton}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.tabActive]}>
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: STUDY_NIGHT_THEME.background, padding: 20, justifyContent: 'space-between' },
  header: { gap: 4 },
  brand: { color: STUDY_NIGHT_THEME.text, fontSize: 24, fontWeight: '700' },
  subtitle: { color: STUDY_NIGHT_THEME.muted, fontSize: 12 },
  heroCard: { backgroundColor: STUDY_NIGHT_THEME.primary, borderRadius: 20, padding: 24, gap: 8 },
  heroLabel: { color: '#DDD6FE', fontSize: 13, fontWeight: '600' },
  heroScore: { color: '#FFFFFF', fontSize: 36, fontWeight: '700' },
  tabBar: { flexDirection: 'row', backgroundColor: STUDY_NIGHT_THEME.surface, borderRadius: 999, padding: 8, justifyContent: 'space-around' },
  tabButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  tabText: { color: STUDY_NIGHT_THEME.muted, fontSize: 12, fontWeight: '600' },
  tabActive: { color: STUDY_NIGHT_THEME.lilac },
});
