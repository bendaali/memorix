import { LinearGradient } from 'expo-linear-gradient';
import {
  BookOpen,
  Brain,
  Calculator,
  Database,
  Network,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import type { AppTheme } from '../theme';
import type { DashboardPayload, Subject } from '../types/memorix';

interface DashboardViewProps {
  data: DashboardPayload;
  theme: AppTheme;
  offline: boolean;
  onOpenSubject: (subjectId: string) => void;
  onOpenCapture: () => void;
  onStartTargetedQuiz: (courseId: string) => void;
  onOpenProgression: () => void;
}

export function SubjectIcon({
  name,
  color,
  size = 20,
}: {
  name: Subject['iconName'];
  color: string;
  size?: number;
}) {
  switch (name) {
    case 'network':
      return <Network size={size} color={color} />;
    case 'database':
      return <Database size={size} color={color} />;
    case 'calculator':
      return <Calculator size={size} color={color} />;
    case 'brain':
      return <Brain size={size} color={color} />;
    default:
      return <BookOpen size={size} color={color} />;
  }
}

export function DashboardView({
  data,
  theme,
  offline,
  onOpenSubject,
  onOpenCapture,
  onStartTargetedQuiz,
  onOpenProgression,
}: DashboardViewProps) {
  const { user, subjects, masteryEvolution, nextRevision } = data;
  const hasCourses = subjects.some((s) => s.courses.length > 0);
  const firstName = user.fullName.split(' ')[0] || 'Étudiant';

  const sparkPoints = (() => {
    const pts =
      masteryEvolution.length > 1
        ? masteryEvolution
        : [
            { label: 'S1', score: user.globalMastery },
            { label: 'Auj.', score: user.globalMastery },
          ];
    const width = 120;
    const height = 42;
    return pts
      .map((p, idx) => {
        const x = (idx / Math.max(1, pts.length - 1)) * width;
        const y =
          height -
          (Math.min(100, Math.max(0, p.score)) / 100) * (height - 8) -
          4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  if (!hasCourses) {
    return (
      <View style={styles.container}>
        <View>
          <Text style={[styles.greetingSub, { color: theme.textMuted }]}>
            Bonjour, {firstName}
          </Text>
          <Text style={[styles.greetingTitle, { color: theme.text }]}>
            Prêt à apprendre ?
          </Text>
        </View>

        <View
          style={[
            styles.emptyCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <View
            style={[
              styles.emptyCircle,
              {
                backgroundColor: theme.brandTintBg,
                borderColor: 'rgba(109, 40, 217, 0.3)',
              },
            ]}
          >
            <BookOpen size={40} color={theme.brandAccentText} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            Aucun cours pour l&apos;instant
          </Text>
          <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
            Importez un PDF, une photo de tableau ou une note vocale pour
            démarrer vos révisions guidées par l&apos;IA.
          </Text>
          <Pressable
            disabled={offline}
            onPress={onOpenCapture}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: theme.brandViolet,
                opacity: offline || pressed ? 0.6 : 1,
              },
            ]}
          >
            <Plus size={20} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>
              Importer mon premier cours
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View>
        <Text style={[styles.greetingSub, { color: theme.textMuted }]}>
          Bonjour, {firstName} · {user.studyLevel}
        </Text>
        <Text style={[styles.greetingTitle, { color: theme.text }]}>
          Prêt à apprendre ?
        </Text>
      </View>

      {/* Hero Row: Global Mastery */}
      <Pressable
        onPress={onOpenProgression}
        style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
      >
        <LinearGradient
          colors={['#6D28D9', '#4C1D95']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroLeft}>
            <Text style={styles.heroLabel}>Maîtrise globale</Text>
            <Text style={styles.heroScore}>{user.globalMastery}%</Text>
            <Text style={styles.heroMeta}>
              {user.coursesCount} cours · {user.quizzesCount} quiz complété{user.quizzesCount > 1 ? 's' : ''}
            </Text>
          </View>
          <View style={styles.heroRight}>
            <Svg width={118} height={42} viewBox="0 0 120 42">
              <Polyline
                fill="none"
                stroke="#4ADE80"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            </Svg>
            <Text style={styles.trendLabel}>Tendance active</Text>
          </View>
        </LinearGradient>
      </Pressable>

      {/* Next Targeted Revision Card */}
      {nextRevision && (
        <View
          style={[
            styles.revisionCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <View style={styles.revisionTop}>
            <View style={{ flex: 1 }}>
              <View style={styles.revisionBadgeRow}>
                <Target size={16} color={theme.brandAccentText} />
                <Text
                  style={[
                    styles.revisionBadgeText,
                    { color: theme.brandAccentText },
                  ]}
                >
                  Révision ciblée
                </Text>
              </View>
              <Text style={[styles.revisionTitle, { color: theme.text }]}>
                {nextRevision.title}
              </Text>
              <Text
                style={[styles.revisionSubtitle, { color: theme.textMuted }]}
              >
                {nextRevision.subtitle}
              </Text>
            </View>
            <Text style={[styles.durationText, { color: theme.textMuted }]}>
              ≈ {nextRevision.durationMinutes} min
            </Text>
          </View>

          {nextRevision.courseId && (
            <Pressable
              onPress={() => onStartTargetedQuiz(nextRevision.courseId!)}
              style={({ pressed }) => [
                styles.revisionCta,
                {
                  backgroundColor: theme.isDark
                    ? theme.brandViolet
                    : '#0F172A',
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Sparkles size={16} color="#FFFFFF" />
              <Text style={styles.revisionCtaText}>Lancer le quiz ciblé</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Subjects Grid (2-column) */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Vos matières
          </Text>
          <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
            {subjects.length} matières
          </Text>
        </View>

        <View style={styles.grid}>
          {subjects.map((subject) => (
            <Pressable
              key={subject.id}
              onPress={() => onOpenSubject(subject.id)}
              style={({ pressed }) => [
                styles.subjectCard,
                {
                  backgroundColor: theme.card,
                  borderColor: pressed ? theme.brandLilac : theme.border,
                },
              ]}
            >
              <View style={styles.subjectTop}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: `${subject.colorHex}22` },
                  ]}
                >
                  <SubjectIcon
                    name={subject.iconName}
                    color={subject.colorHex}
                  />
                </View>
                <Text style={[styles.courseCount, { color: theme.textMuted }]}>
                  {subject.courses.length} cours
                </Text>
              </View>

              <View style={styles.subjectBottom}>
                <Text
                  numberOfLines={1}
                  style={[styles.subjectName, { color: theme.text }]}
                >
                  {subject.name}
                </Text>
                <Text
                  style={[styles.subjectMastery, { color: subject.colorHex }]}
                >
                  {subject.masteryRate}% acquis
                </Text>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: theme.elevated },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(100, Math.max(0, subject.masteryRate))}%`,
                        backgroundColor: subject.colorHex,
                      },
                    ]}
                  />
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 20,
  },
  greetingSub: {
    fontSize: 13,
  },
  greetingTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
  },
  emptyCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
  },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  heroCard: {
    borderRadius: 16,
    padding: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    shadowColor: '#6D28D9',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 6,
  },
  heroLeft: {
    gap: 4,
    flex: 1,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#DDD6FE',
  },
  heroScore: {
    fontSize: 36,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  heroMeta: {
    fontSize: 12,
    color: 'rgba(221, 214, 254, 0.9)',
  },
  heroRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  trendLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6EE7B7',
  },
  revisionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  revisionTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  revisionBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  revisionBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  revisionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  revisionSubtitle: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  durationText: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  revisionCta: {
    minHeight: 44,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  revisionCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  sectionCount: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  subjectCard: {
    width: '48%',
    flexGrow: 1,
    minHeight: 134,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
    gap: 14,
  },
  subjectTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseCount: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  subjectBottom: {
    gap: 6,
  },
  subjectName: {
    fontSize: 14,
    fontWeight: '600',
  },
  subjectMastery: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
});
