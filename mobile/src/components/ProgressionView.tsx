import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  History,
  Network,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Path, Polyline, Text as SvgText } from 'react-native-svg';
import { api, loadOfflineCache } from '../lib/api';
import { playTap } from '../lib/sound';
import type { AppTheme } from '../theme';
import type {
  MasteryNode,
  ProgressionPayload,
  QuizSession,
} from '../types/memorix';
import { QuizReviewModal, formatQuizDate } from './QuizReviewModal';

interface ProgressionViewProps {
  data: ProgressionPayload;
  theme: AppTheme;
  offline?: boolean;
  onStartTargetedQuiz: (courseId: string, weakNotions?: string[]) => void;
  onReplayQuiz?: (quiz: QuizSession) => void;
  onOpenCourse: (courseId: string) => void;
  onDataRefresh?: () => void;
}

const GRAPH_W = 340;
const GRAPH_H = 340;

export function ProgressionView({
  data,
  theme,
  offline = false,
  onStartTargetedQuiz,
  onReplayQuiz,
  onOpenCourse,
  onDataRefresh,
}: ProgressionViewProps) {
  const [selectedNode, setSelectedNode] = useState<MasteryNode | null>(
    data.graphNodes.find((n) => n.level === 'faible') ||
      data.graphNodes[0] ||
      null
  );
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

  // Position graph nodes into clean rows by tier
  const nodePositions = (() => {
    const byTier = new Map<number, MasteryNode[]>();
    data.graphNodes.forEach((n) => {
      const list = byTier.get(n.tier) || [];
      list.push(n);
      byTier.set(n.tier, list);
    });
    const map = new Map<string, { x: number; y: number }>();
    const tiers = Array.from(byTier.keys()).sort((a, b) => a - b);
    tiers.forEach((tier, tIdx) => {
      const nodes = byTier.get(tier) || [];
      const y = 44 + tIdx * 84;
      nodes.forEach((n, idx) => {
        const x = ((idx + 1) / (nodes.length + 1)) * GRAPH_W;
        map.set(n.id, { x, y });
      });
    });
    return map;
  })();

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

  const firstRec = data.recommendations[0];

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

      {/* Interactive Knowledge / Mastery Graph */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border, gap: 14 },
        ]}
      >
        <View style={styles.rowBetween}>
          <View style={styles.rowCenterGap}>
            <Network size={16} color={theme.brandAccentText} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Graphe de maîtrise
            </Text>
          </View>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <CheckCircle2 size={13} color="#10B981" />
            <Text style={[styles.legendText, { color: '#10B981' }]}>
              Maîtrisé
            </Text>
          </View>
          <View style={styles.legendItem}>
            <Clock size={13} color="#F59E0B" />
            <Text style={[styles.legendText, { color: '#F59E0B' }]}>Moyen</Text>
          </View>
          <View style={styles.legendItem}>
            <AlertCircle size={13} color="#EF4444" />
            <Text style={[styles.legendText, { color: '#EF4444' }]}>
              Faible
            </Text>
          </View>
        </View>

        {data.graphNodes.length === 0 ? (
          <Text
            style={[
              styles.metaSmall,
              {
                color: theme.textMuted,
                textAlign: 'center',
                paddingVertical: 24,
              },
            ]}
          >
            Importez des cours et complétez un quiz pour construire votre graphe
            de maîtrise.
          </Text>
        ) : (
          <>
            <View
              style={[
                styles.graphFrame,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ width: GRAPH_W, height: GRAPH_H }}>
                  <Svg
                    width={GRAPH_W}
                    height={GRAPH_H}
                    viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
                  >
                    {data.graphNodes.map((node) => {
                      const pos = nodePositions.get(node.id);
                      if (!pos) return null;
                      return node.parentIds.map((pid) => {
                        const pPos = nodePositions.get(pid);
                        if (!pPos) return null;
                        const isHighlight = selectedNode?.id === node.id;
                        return (
                          <Path
                            key={`${pid}-${node.id}`}
                            d={`M ${pPos.x} ${pPos.y + 18} C ${pPos.x} ${pPos.y + 44}, ${pos.x} ${pos.y - 44}, ${pos.x} ${pos.y - 18}`}
                            fill="none"
                            stroke={isHighlight ? '#7C3AED' : '#475569'}
                            strokeWidth={isHighlight ? 2.5 : 1.75}
                            strokeDasharray={
                              node.level === 'faible' ? '4 3' : undefined
                            }
                          />
                        );
                      });
                    })}
                  </Svg>

                  {data.graphNodes.map((node) => {
                    const pos = nodePositions.get(node.id);
                    if (!pos) return null;
                    const isSelected = selectedNode?.id === node.id;

                    const bg =
                      node.level === 'maitrise'
                        ? theme.emeraldBg
                        : node.level === 'moyen'
                          ? theme.amberBg
                          : theme.redBg;
                    const border =
                      node.level === 'maitrise'
                        ? '#10B981'
                        : node.level === 'moyen'
                          ? '#F59E0B'
                          : '#EF4444';
                    const textColor =
                      node.level === 'maitrise'
                        ? theme.emeraldText
                        : node.level === 'moyen'
                          ? theme.amberText
                          : theme.redText;

                    return (
                      <Pressable
                        key={node.id}
                        onPress={() => setSelectedNode(node)}
                        style={[
                          styles.graphNodePill,
                          {
                            left: Math.max(8, pos.x - 58),
                            top: pos.y - 18,
                            backgroundColor: bg,
                            borderColor: isSelected ? '#A78BFA' : border,
                            borderWidth: isSelected ? 2 : 1,
                          },
                        ]}
                      >
                        {node.level === 'maitrise' && (
                          <CheckCircle2 size={13} color="#10B981" />
                        )}
                        {node.level === 'moyen' && (
                          <Clock size={13} color="#F59E0B" />
                        )}
                        {node.level === 'faible' && (
                          <AlertCircle size={13} color="#EF4444" />
                        )}
                        <Text
                          numberOfLines={1}
                          style={[styles.graphNodeText, { color: textColor }]}
                        >
                          {node.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>

            {selectedNode && (
              <View
                style={[
                  styles.selectedNodeCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text
                    style={[styles.boldMid, { color: theme.text, flex: 1 }]}
                  >
                    {selectedNode.fullTitle}
                  </Text>
                  <Text
                    style={[
                      styles.boldSmall,
                      { color: theme.brandAccentText },
                    ]}
                  >
                    {selectedNode.masteryPercent}%
                  </Text>
                </View>
                <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                  {selectedNode.description} — {selectedNode.definition}
                </Text>
                <View style={styles.rowCenterGap}>
                  <Pressable
                    onPress={() =>
                      onStartTargetedQuiz(selectedNode.courseId, [
                        selectedNode.label,
                      ])
                    }
                    style={[
                      styles.nodePrimaryBtn,
                      { backgroundColor: theme.brandViolet },
                    ]}
                  >
                    <Text style={styles.nodePrimaryBtnText}>Quiz ciblé</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => onOpenCourse(selectedNode.courseId)}
                    style={[
                      styles.nodeSecondaryBtn,
                      { borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.boldSmall, { color: theme.text }]}>
                      Ouvrir
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </>
        )}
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
            Aucune lacune critique détectée pour l&apos;instant.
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
                data.weakNotions.map((w) => w.label)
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
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
  graphFrame: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 8,
    alignItems: 'center',
  },
  graphNodePill: {
    position: 'absolute',
    minWidth: 104,
    maxWidth: 132,
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  graphNodeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  selectedNodeCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  nodePrimaryBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodePrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  nodeSecondaryBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
