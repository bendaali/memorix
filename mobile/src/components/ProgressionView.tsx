import {
  ChevronRight,
  History,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Polyline, Text as SvgText } from 'react-native-svg';
import { api, loadOfflineCache } from '../lib/api';
import { playTap } from '../lib/sound';
import type { AppTheme } from '../theme';
import type {
  ProgressionPayload,
  QuizSession,
} from '../types/memorix';
import { KnowledgeGraph } from './KnowledgeGraph';
import { QuizReviewModal, formatQuizDate } from './QuizReviewModal';

interface ProgressionViewProps {
  data: ProgressionPayload;
  theme: AppTheme;
  offline?: boolean;
  onStartTargetedQuiz: (courseId: string, weakNotions?: string[]) => void;
  onReplayQuiz?: (quiz: QuizSession) => void;
  onOpenCourse: (courseId: string) => void;
  selectedId?: string;
  onSelect: (id: string) => void;
  onDataRefresh?: () => void;
}


export function ProgressionView({
  data,
  theme,
  offline = false,
  onStartTargetedQuiz,
  onReplayQuiz,
  onOpenCourse,
  onDataRefresh,
  selectedId,
  onSelect,
}: ProgressionViewProps) {
  const [pastQuizzes, setPastQuizzes] = useState<QuizSession[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [reviewingQuiz, setReviewingQuiz] = useState<QuizSession | null>(null);

  useEffect(() => {
    if (offline) {
      void loadOfflineCache().then((c) => {
        setPastQuizzes(c.cachedQuizzes || []);
      });
      return;
    }
    setLoadingQuizzes(true);
    void api
      .quizzes()
      .then((res) => setPastQuizzes(res.quizzes))
      .catch(() => {
        void loadOfflineCache().then((c) =>
          setPastQuizzes(c.cachedQuizzes || [])
        );
      })
      .finally(() => setLoadingQuizzes(false));
  }, [offline, data.globalMastery]);

  const handleDeleteQuiz = async (quizId: string) => {
    await api.deleteQuiz(quizId);
    setPastQuizzes((prev) => prev.filter((q) => q.id !== quizId));
    onDataRefresh?.();
  };

  const evolutionPts =
    data.evolution.length > 1
      ? data.evolution
      : [
          { label: 'S1', score: data.globalMastery },
          { label: 'Auj.', score: data.globalMastery },
        ];

  const chartPoints = evolutionPts
    .map((p, idx) => {
      const x = 18 + (idx / Math.max(1, evolutionPts.length - 1)) * 284;
      const y = 84 - (Math.min(100, Math.max(0, p.score)) / 100) * 68;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const firstRec = data.weakNotions.find(n => n.courseId === data.recommendations[0]?.courseId) ?? data.weakNotions[0];

  return (
    <View style={styles.container}>
      {/* Header + Delta Badge */}
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.titleLg, { color: theme.text }]}>
            Progression
          </Text>
          <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
            Suivi par matière, graphe de maîtrise et recommandations ciblées
          </Text>
        </View>
        <View
          style={[
            styles.deltaBadge,
            { backgroundColor: theme.emeraldBg },
          ]}
        >
          <TrendingUp size={15} color={theme.emeraldText} />
          <Text style={[styles.boldSmall, { color: theme.emeraldText }]}>
            {data.masteryDelta >= 0
              ? `+${data.masteryDelta}`
              : data.masteryDelta}
            %
          </Text>
        </View>
      </View>

      <KnowledgeGraph data={data} theme={theme} selectedId={selectedId}
        onSelect={onSelect} onQuiz={onStartTargetedQuiz} onOpen={onOpenCourse} />

      {/* Evolution Line Chart */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border, gap: 12 },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.boldMid, { color: theme.text }]}>
            Évolution de la maîtrise
          </Text>
          <Text
            style={[
              styles.bigScore,
              { color: theme.brandAccentText },
            ]}
          >
            {data.globalMastery}%
          </Text>
        </View>
        <Svg width="100%" height={112} viewBox="0 0 320 105">
          <Polyline
            fill="none"
            stroke="#7C3AED"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={chartPoints}
          />
          {evolutionPts.map((pt, idx) => {
            const x = 18 + (idx / Math.max(1, evolutionPts.length - 1)) * 284;
            const y = 84 - (Math.min(100, Math.max(0, pt.score)) / 100) * 68;
            return (
              <React.Fragment key={pt.label + idx}>
                <Circle cx={x} cy={y} r="4.5" fill="#A78BFA" />
                <SvgText
                  x={x}
                  y="101"
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="9"
                >
                  {pt.label}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      </View>

      {/* Per-Subject Bars */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border, gap: 14 },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Par matière
        </Text>
        <View style={{ gap: 12 }}>
          {data.subjects.map((subj) => (
            <View key={subj.id} style={styles.subjectBarRow}>
              <Text
                numberOfLines={1}
                style={[styles.subjectLabel, { color: theme.text }]}
              >
                {subj.name}
              </Text>
              <View
                style={[
                  styles.barTrack,
                  { backgroundColor: theme.elevated },
                ]}
              >
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${Math.min(100, Math.max(0, subj.masteryRate))}%`,
                      backgroundColor: subj.colorHex,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.subjectPct, { color: theme.text }]}>
                {subj.masteryRate}%
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Recommendations */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border, gap: 12 },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Recommandations
        </Text>

        {data.recommendations.length === 0 ? (
          <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
            Les recommandations apparaîtront après un quiz.
          </Text>
        ) : (
          <View style={{ gap: 10 }}>
            {data.recommendations.map((rec) => {
              const prioBg =
                rec.priority === 'Prioritaire'
                  ? '#DC2626'
                  : rec.priority === 'Important'
                    ? '#F59E0B'
                    : '#2563EB';
              const prioText =
                rec.priority === 'Important' ? '#020617' : '#FFFFFF';
              return (
                <Pressable
                  key={rec.id}
                  onPress={() => onOpenCourse(rec.courseId)}
                  style={[
                    styles.recItem,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <View
                      style={[
                        styles.prioPill,
                        { backgroundColor: prioBg },
                      ]}
                    >
                      <Text
                        style={[styles.prioPillText, { color: prioText }]}
                      >
                        {rec.priority}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[styles.boldMid, { color: theme.text }]}
                    >
                      {rec.notionName}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.metaSmall, { color: theme.textMuted }]}
                    >
                      {rec.sourceLabel}
                    </Text>
                  </View>
                  <View style={styles.rowCenterGap}>
                    <Text
                      style={[
                        styles.boldSmall,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      Ouvrir
                    </Text>
                    <ChevronRight size={15} color={theme.brandAccentText} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {firstRec && (
          <Pressable
            onPress={() =>
              onStartTargetedQuiz(
                firstRec.courseId,
                data.weakNotions.filter(w => w.courseId === firstRec.courseId).map(w => w.label)
              )
            }
            style={[
              styles.fullCtaBtn,
              { backgroundColor: theme.brandViolet },
            ]}
          >
            <Sparkles size={16} color="#FFFFFF" />
            <Text style={styles.fullCtaText}>
              Lancer un quiz sur mes lacunes
            </Text>
          </Pressable>
        )}
      </View>

      {/* Past Quizzes & Scores History */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border, gap: 12 },
        ]}
      >
        <View style={styles.rowBetween}>
          <View style={styles.rowCenterGap}>
            <History size={16} color={theme.brandAccentText} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Historique des quiz ({pastQuizzes.length})
            </Text>
          </View>
          {loadingQuizzes && (
            <ActivityIndicator size="small" color={theme.brandAccentText} />
          )}
        </View>

        {pastQuizzes.length === 0 ? (
          <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
            Vos anciens quiz, scores et réponses détaillées apparaîtront ici dès
            votre première tentative.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {pastQuizzes.map((q) => {
              const hasScore =
                q.scoreObtained !== null && q.scoreObtained !== undefined;
              const pct = hasScore
                ? Math.round(
                    ((q.scoreObtained ?? 0) / Math.max(1, q.questions.length)) *
                      100
                  )
                : null;
              const badgeBg =
                pct === null
                  ? theme.elevated
                  : pct >= 80
                    ? theme.emeraldBg
                    : pct >= 50
                      ? theme.amberBg
                      : theme.redBg;
              const badgeColor =
                pct === null
                  ? theme.textMuted
                  : pct >= 80
                    ? theme.emeraldText
                    : pct >= 50
                      ? theme.amberText
                      : theme.redText;
              return (
                <Pressable
                  key={q.id}
                  onPress={() => {
                    playTap();
                    setReviewingQuiz(q);
                  }}
                  style={[
                    styles.recItem,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      numberOfLines={1}
                      style={[styles.boldMid, { color: theme.text }]}
                    >
                      {q.courseTitle}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.metaSmall, { color: theme.textMuted }]}
                    >
                      {q.subjectName} · {formatQuizDate(q.takenAt)}
                    </Text>
                  </View>
                  <View style={styles.rowCenterGap}>
                    <View
                      style={[
                        styles.quizScoreBadge,
                        { backgroundColor: badgeBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.quizScoreText,
                          { color: badgeColor },
                        ]}
                      >
                        {hasScore
                          ? `${q.scoreObtained}/${q.questions.length} · ${pct}%`
                          : 'En cours'}
                      </Text>
                    </View>
                    <ChevronRight size={15} color={theme.textMuted} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <QuizReviewModal
        quiz={reviewingQuiz}
        theme={theme}
        offline={offline}
        onClose={() => setReviewingQuiz(null)}
        onReplayQuiz={onReplayQuiz}
        onDeleteQuiz={handleDeleteQuiz}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 18 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  titleLg: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  bigScore: { fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  boldMid: { fontSize: 14, fontWeight: '600' },
  boldSmall: { fontSize: 12, fontWeight: '600' },
  metaSmall: { fontSize: 12, lineHeight: 17 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowCenterGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  subjectBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  subjectLabel: {
    width: 96,
    fontSize: 12,
    fontWeight: '500',
  },
  barTrack: {
    flex: 1,
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  subjectPct: {
    width: 38,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  recItem: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  prioPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    marginBottom: 2,
  },
  prioPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  fullCtaBtn: {
    minHeight: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  fullCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  quizScoreBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  quizScoreText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
