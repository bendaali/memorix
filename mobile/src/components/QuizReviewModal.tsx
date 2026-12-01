import {
  CheckCircle2,
  RotateCcw,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { playPop, playTap } from '../lib/sound';
import type { AppTheme } from '../theme';
import type { QuizSession } from '../types/memorix';

interface QuizReviewModalProps {
  quiz: QuizSession | null;
  theme: AppTheme;
  offline: boolean;
  onClose: () => void;
  onReplayQuiz?: (quiz: QuizSession) => void;
  onDeleteQuiz?: (quizId: string) => Promise<void> | void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function formatQuizDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function QuizReviewModal({
  quiz,
  theme,
  offline,
  onClose,
  onReplayQuiz,
  onDeleteQuiz,
}: QuizReviewModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!quiz) return null;

  const total = Math.max(1, quiz.questions.length);
  const hasScore = quiz.scoreObtained !== null && quiz.scoreObtained !== undefined;
  const score = quiz.scoreObtained ?? 0;
  const pct = hasScore ? Math.round((score / total) * 100) : null;

  const scoreColor =
    pct === null
      ? theme.textMuted
      : pct >= 80
        ? theme.emeraldText
        : pct >= 50
          ? theme.amberText
          : theme.redText;
  const scoreBg =
    pct === null
      ? theme.elevated
      : pct >= 80
        ? theme.emeraldBg
        : pct >= 50
          ? theme.amberBg
          : theme.redBg;

  const correctionMap = new Map(
    (quiz.corrections || []).map((c) => [c.questionId, c])
  );

  const handleConfirmDelete = async () => {
    if (!onDeleteQuiz) return;
    setDeleting(true);
    try {
      await onDeleteQuiz(quiz.id);
      setConfirmingDelete(false);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      visible={Boolean(quiz)}
      animationType="slide"
      onRequestClose={() => {
        setConfirmingDelete(false);
        onClose();
      }}
    >
      <SafeAreaView
        style={[styles.safeRoot, { backgroundColor: theme.canvas }]}
      >
        {/* Top Header */}
        <View
          style={[
            styles.header,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={[styles.headerSub, { color: theme.brandAccentText }]}
            >
              {quiz.subjectName} · {formatQuizDate(quiz.takenAt)}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.headerTitle, { color: theme.text }]}
            >
              {quiz.courseTitle}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {onDeleteQuiz && !offline && (
              <Pressable
                onPress={() => {
                  playTap();
                  setConfirmingDelete(true);
                }}
                accessibilityLabel="Supprimer ce quiz"
                style={[
                  styles.iconBtn,
                  { backgroundColor: theme.redBg, borderColor: theme.redBorder },
                ]}
              >
                <Trash2 size={16} color={theme.redText} />
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                playTap();
                setConfirmingDelete(false);
                onClose();
              }}
              accessibilityLabel="Fermer"
              style={[
                styles.iconBtn,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <X size={18} color={theme.text} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollBody}
        >
          {/* Inline Delete Confirmation */}
          {confirmingDelete && (
            <View
              style={[
                styles.confirmBox,
                { backgroundColor: theme.redBg, borderColor: theme.redBorder },
              ]}
            >
              <Text style={[styles.confirmTitle, { color: theme.redText }]}>
                Supprimer ce quiz de l&apos;historique ?
              </Text>
              <View style={styles.confirmBtns}>
                <Pressable
                  disabled={deleting}
                  onPress={() => setConfirmingDelete(false)}
                  style={[
                    styles.confirmCancelBtn,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.boldSmall, { color: theme.text }]}>
                    Annuler
                  </Text>
                </Pressable>
                <Pressable
                  disabled={deleting}
                  onPress={() => void handleConfirmDelete()}
                  style={[
                    styles.confirmDeleteBtn,
                    { opacity: deleting ? 0.6 : 1 },
                  ]}
                >
                  <Text style={styles.confirmDeleteText}>
                    {deleting ? 'Suppression…' : 'Supprimer'}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Score Summary Card */}
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <View style={styles.summaryRow}>
              <View
                style={[styles.trophyBox, { backgroundColor: scoreBg }]}
              >
                <Trophy size={24} color={scoreColor} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>
                  {hasScore ? 'Score obtenu' : 'Quiz non terminé'}
                </Text>
                <View style={styles.scoreLine}>
                  <Text style={[styles.scoreBig, { color: theme.text }]}>
                    {hasScore ? `${score}/${quiz.questions.length}` : '—'}
                  </Text>
                  {pct !== null && (
                    <View style={[styles.pctPill, { backgroundColor: scoreBg }]}>
                      <Text style={[styles.pctText, { color: scoreColor }]}>
                        {pct}%
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {quiz.weakNotions.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={[styles.microLabel, { color: theme.textMuted }]}>
                  Notions à revoir
                </Text>
                <View style={styles.wrapRow}>
                  {quiz.weakNotions.map((tag, idx) => (
                    <View
                      key={`${tag}-${idx}`}
                      style={[
                        styles.weakPill,
                        {
                          backgroundColor: theme.amberBg,
                          borderColor: theme.amberBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.weakPillText, { color: theme.amberText }]}
                      >
                        {tag}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {onReplayQuiz && (
              <Pressable
                onPress={() => {
                  playPop();
                  onClose();
                  onReplayQuiz(quiz);
                }}
                style={[
                  styles.replayBtn,
                  { backgroundColor: theme.brandViolet },
                ]}
              >
                <RotateCcw size={15} color="#FFFFFF" />
                <Text style={styles.replayBtnText}>Refaire ce quiz</Text>
              </Pressable>
            )}
          </View>

          {/* Question-by-Question Review */}
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Détail des réponses ({quiz.questions.length} questions)
          </Text>

          {quiz.questions.map((q, qIdx) => {
            const corr =
              correctionMap.get(q.id) ||
              (quiz.corrections || [])[qIdx] ||
              null;
            const selectedIdx =
              corr && typeof corr.selectedIndex === 'number'
                ? corr.selectedIndex
                : -1;
            const isCorrect = corr ? corr.isCorrect : false;

            return (
              <View
                key={q.id || qIdx}
                style={[
                  styles.questionCard,
                  { backgroundColor: theme.card, borderColor: theme.border },
                ]}
              >
                <View style={styles.questionTop}>
                  <Text
                    style={[
                      styles.questionNum,
                      { color: theme.brandAccentText },
                    ]}
                  >
                    Question {qIdx + 1} · {q.notionTag}
                  </Text>
                  {corr ? (
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: isCorrect
                            ? theme.emeraldBg
                            : theme.redBg,
                        },
                      ]}
                    >
                      {isCorrect ? (
                        <CheckCircle2 size={13} color={theme.emeraldText} />
                      ) : (
                        <XCircle size={13} color={theme.redText} />
                      )}
                      <Text
                        style={[
                          styles.statusText,
                          {
                            color: isCorrect
                              ? theme.emeraldText
                              : theme.redText,
                          },
                        ]}
                      >
                        {isCorrect ? 'Correct' : 'Incorrect'}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                      Non répondu
                    </Text>
                  )}
                </View>

                <Text style={[styles.questionPrompt, { color: theme.text }]}>
                  {q.prompt}
                </Text>

                <View style={{ gap: 8 }}>
                  {q.options.map((opt, oIdx) => {
                    const isRightOpt = oIdx === q.correctIndex;
                    const isUserPick = oIdx === selectedIdx;

                    let bg = theme.surface;
                    let border = theme.border;
                    let labelColor = theme.textSecondary;
                    let tagLabel: string | null = null;

                    if (isRightOpt) {
                      bg = theme.emeraldBg;
                      border = '#10B981';
                      labelColor = theme.emeraldText;
                      tagLabel = isUserPick
                        ? 'Votre réponse · Correct'
                        : 'Bonne réponse';
                    } else if (isUserPick) {
                      bg = theme.redBg;
                      border = '#EF4444';
                      labelColor = theme.redText;
                      tagLabel = 'Votre réponse';
                    }

                    return (
                      <View
                        key={oIdx}
                        style={[
                          styles.optionRow,
                          { backgroundColor: bg, borderColor: border },
                        ]}
                      >
                        <View
                          style={[
                            styles.optionLetter,
                            {
                              backgroundColor: isRightOpt
                                ? '#10B981'
                                : isUserPick
                                  ? '#EF4444'
                                  : theme.elevated,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.optionLetterText,
                              {
                                color:
                                  isRightOpt || isUserPick
                                    ? '#FFFFFF'
                                    : theme.textSecondary,
                              },
                            ]}
                          >
                            {OPTION_LETTERS[oIdx] || oIdx + 1}
                          </Text>
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text
                            style={[styles.optionText, { color: labelColor }]}
                          >
                            {opt}
                          </Text>
                          {tagLabel && (
                            <Text
                              style={[
                                styles.optionTag,
                                {
                                  color: isRightOpt
                                    ? theme.emeraldText
                                    : theme.redText,
                                },
                              ]}
                            >
                              {tagLabel}
                            </Text>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>

                {Boolean(q.explanation) && (
                  <View
                    style={[
                      styles.explainBox,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.explainTitle,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      Explication · {q.sourceLabel}
                    </Text>
                    <Text
                      style={[
                        styles.explainBody,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {q.explanation}
                    </Text>
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  confirmBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  confirmTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  confirmBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmCancelBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDeleteBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDeleteText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  summaryCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  trophyBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  scoreLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  scoreBig: {
    fontSize: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pctPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pctText: {
    fontSize: 12,
    fontWeight: '700',
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  weakPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  weakPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  replayBtn: {
    minHeight: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  replayBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  questionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  questionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  questionNum: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaSmall: {
    fontSize: 11,
  },
  boldSmall: {
    fontSize: 12,
    fontWeight: '600',
  },
  questionPrompt: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  optionRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionLetter: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLetterText: {
    fontSize: 11,
    fontWeight: '700',
  },
  optionText: {
    fontSize: 13,
    lineHeight: 18,
  },
  optionTag: {
    fontSize: 10,
    fontWeight: '700',
  },
  explainBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  explainTitle: {
    fontSize: 11,
    fontWeight: '700',
  },
  explainBody: {
    fontSize: 12,
    lineHeight: 18,
  },
});
