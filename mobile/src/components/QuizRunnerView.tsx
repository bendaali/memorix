import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Flame,
  Trophy,
  X,
  XCircle,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../lib/api';
import {
  playCorrect,
  playPop,
  playQuizComplete,
  playTap,
  playWhoosh,
  playWrong,
} from '../lib/sound';
import type { AppTheme } from '../theme';
import type { QuizSession } from '../types/memorix';
import { ConfettiBurst } from './Effects';

interface QuizRunnerViewProps {
  quiz: QuizSession;
  theme: AppTheme;
  offline: boolean;
  onClose: () => void;
  onCompleted: (completedQuiz: QuizSession) => void;
  onViewRecommendations: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function QuizRunnerView({
  quiz,
  theme,
  offline,
  onClose,
  onCompleted,
  onViewRecommendations,
}: QuizRunnerViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [validated, setValidated] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [localOnly, setLocalOnly] = useState(offline);
  const [submitting, setSubmitting] = useState(false);
  const [streak, setStreak] = useState(0);
  const [completedQuiz, setCompletedQuiz] = useState<QuizSession | null>(
    quiz.scoreObtained !== null ? quiz : null
  );

  // Native Animated values
  const questionSlide = useRef(new Animated.Value(0)).current;
  const questionOpacity = useRef(new Animated.Value(1)).current;
  const shakeX = useRef(new Animated.Value(0)).current;
  const correctPop = useRef(new Animated.Value(1)).current;
  const feedbackSlide = useRef(new Animated.Value(28)).current;
  const feedbackOpacity = useRef(new Animated.Value(0)).current;
  const resultScale = useRef(new Animated.Value(0.6)).current;
  const resultOpacity = useRef(new Animated.Value(0)).current;

  const currentQuestion = quiz.questions[currentIndex];
  const total = quiz.questions.length;

  useEffect(() => {
    questionSlide.setValue(26);
    questionOpacity.setValue(0);
    Animated.parallel([
      Animated.timing(questionOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(questionSlide, {
        toValue: 0,
        stiffness: 350,
        damping: 26,
        useNativeDriver: true,
      }),
    ]).start();
  }, [currentIndex, questionOpacity, questionSlide]);

  useEffect(() => {
    if (!completedQuiz) return;
    const score = completedQuiz.scoreObtained ?? 0;
    const ratio = score / Math.max(1, completedQuiz.questions.length);
    playQuizComplete(ratio);

    resultScale.setValue(0.6);
    resultOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(resultScale, {
        toValue: 1,
        stiffness: 280,
        damping: 18,
        useNativeDriver: true,
      }),
      Animated.timing(resultOpacity, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
    ]).start();
  }, [completedQuiz, resultOpacity, resultScale]);

  const handleValidate = () => {
    if (selectedOption === null || !currentQuestion) return;
    const right = selectedOption === currentQuestion.correctIndex;
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: selectedOption }));
    setValidated(true);

    feedbackSlide.setValue(24);
    feedbackOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(feedbackSlide, {
        toValue: 0,
        stiffness: 360,
        damping: 26,
        useNativeDriver: true,
      }),
      Animated.timing(feedbackOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();

    if (right) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      playCorrect(nextStreak);
      Animated.sequence([
        Animated.spring(correctPop, {
          toValue: 1.045,
          stiffness: 500,
          damping: 16,
          useNativeDriver: true,
        }),
        Animated.spring(correctPop, {
          toValue: 1,
          stiffness: 400,
          damping: 22,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      setStreak(0);
      playWrong();
      Animated.sequence([
        Animated.timing(shakeX, { toValue: -9, duration: 48, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: 9, duration: 48, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: -6, duration: 48, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: 6, duration: 48, useNativeDriver: true }),
        Animated.timing(shakeX, { toValue: 0, duration: 45, useNativeDriver: true }),
      ]).start();
    }
  };

  const buildLocalCompletion = (): QuizSession => {
    let correct = 0;
    const weak = new Set<string>();
    const corrections = quiz.questions.map((q) => {
      const sel = answers[q.id] ?? -1;
      const ok = sel === q.correctIndex;
      if (ok) correct += 1;
      else if (q.notionTag) weak.add(q.notionTag);
      return {
        questionId: q.id,
        prompt: q.prompt,
        selectedIndex: sel,
        correctIndex: q.correctIndex,
        isCorrect: ok,
        explanation: q.explanation,
        sourceLabel: q.sourceLabel,
        notionTag: q.notionTag,
      };
    });
    return {
      ...quiz,
      scoreObtained: correct,
      weakNotions: Array.from(weak),
      corrections,
    };
  };

  const handleContinue = async () => {
    if (currentIndex + 1 < total) {
      playWhoosh();
      setCurrentIndex((i) => i + 1);
      setSelectedOption(null);
      setValidated(false);
      return;
    }

    setSubmitting(true);
    try {
      if (offline) {
        const localDone = buildLocalCompletion();
        setCompletedQuiz(localDone);
        onCompleted(localDone);
      } else {
        try {
          const res = await api.submitQuiz(quiz.id, answers);
          setCompletedQuiz(res.quiz);
          onCompleted(res.quiz);
        } catch {
          setLocalOnly(true);
          const localDone = buildLocalCompletion();
          setCompletedQuiz(localDone);
          onCompleted(localDone);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Result & Detailed Celebration Screen
  if (completedQuiz) {
    const score = completedQuiz.scoreObtained ?? 0;
    const totalQ = Math.max(1, completedQuiz.questions.length);
    const ratio = score / totalQ;
    const wrongItems = completedQuiz.corrections.filter((c) => !c.isCorrect);
    const ringColor =
      ratio >= 0.7 ? '#10B981' : ratio >= 0.4 ? '#F59E0B' : '#EF4444';

    return (
      <View style={styles.container}>
        <View style={styles.rowBetween}>
          <Text style={[styles.titleMd, { color: theme.text }]}>
            Résultat du quiz
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityLabel="Fermer"
            style={[
              styles.roundBtn,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <X size={20} color={theme.text} />
          </Pressable>
        </View>

        <View
          style={[
            styles.scoreCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <ConfettiBurst active={ratio >= 0.5} count={ratio >= 0.8 ? 32 : 20} />

          <Animated.View
            style={{
              alignItems: 'center',
              gap: 10,
              opacity: resultOpacity,
              transform: [{ scale: resultScale }],
            }}
          >
            {ratio >= 0.7 && (
              <View style={styles.trophyPill}>
                <Trophy size={15} color="#F59E0B" />
                <Text style={styles.trophyText}>
                  {ratio === 1 ? 'Score parfait !' : 'Bravo !'}
                </Text>
              </View>
            )}

            <View style={[styles.scoreCircle, { borderColor: ringColor }]}>
              <Text style={[styles.scoreNumber, { color: ringColor }]}>
                {score}/{completedQuiz.questions.length}
              </Text>
              <Text style={[styles.microLabel, { color: theme.textMuted }]}>
                {Math.round(ratio * 100)}%
              </Text>
            </View>

            <Text style={[styles.titleMd, { color: theme.text }]}>
              {ratio >= 0.8
                ? 'Très bien !'
                : ratio >= 0.5
                  ? 'Bon effort, continuez !'
                  : 'Notions à consolider'}
            </Text>
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              {completedQuiz.courseTitle} · {localOnly || offline ? 'entraînement local, progression non enregistrée' : 'maîtrise mise à jour'}
            </Text>
          </Animated.View>
        </View>

        {wrongItems.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Correction détaillée
            </Text>
            {wrongItems.map((item) => (
              <View
                key={item.questionId}
                style={[
                  styles.wrongCard,
                  {
                    backgroundColor: theme.redBg,
                    borderColor: theme.redBorder,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.wrongPill}>
                    <Text style={styles.wrongPillText}>
                      Incorrecte · {item.notionTag}
                    </Text>
                  </View>
                  <Text style={[styles.microMuted, { color: theme.textMuted }]}>
                    {item.sourceLabel}
                  </Text>
                </View>
                <Text style={[styles.boldMid, { color: theme.text }]}>
                  {item.prompt}
                </Text>
                <Text
                  style={[styles.metaSmall, { color: theme.textSecondary }]}
                >
                  {item.explanation}
                </Text>
              </View>
            ))}
          </View>
        )}

        {completedQuiz.weakNotions.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={[styles.boldSmall, { color: theme.textMuted }]}>
              Notions à revoir
            </Text>
            <View style={styles.wrapRow}>
              {completedQuiz.weakNotions.map((notion) => (
                <View
                  key={notion}
                  style={[
                    styles.weakChip,
                    {
                      backgroundColor: theme.amberBg,
                      borderColor: theme.amberBorder,
                    },
                  ]}
                >
                  <Text
                    style={[styles.boldSmall, { color: theme.amberText }]}
                  >
                    {notion}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={{ gap: 10 }}>
          <Pressable
            onPress={() => {
              playPop();
              onViewRecommendations();
            }}
            style={[
              styles.primaryBtn,
              { backgroundColor: theme.brandViolet },
            ]}
          >
            <Text style={styles.primaryBtnText}>Voir mes recommandations</Text>
            <ChevronRight size={16} color="#FFFFFF" />
          </Pressable>
          <Pressable
            onPress={onClose}
            style={[styles.outlineBtn, { borderColor: theme.border }]}
          >
            <Text style={[styles.boldMid, { color: theme.text }]}>
              Terminer
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!currentQuestion) return null;
  const isCorrect = selectedOption === currentQuestion.correctIndex;

  return (
    <View style={styles.container}>
      {/* Progress Header + Live Streak */}
      <View style={styles.rowCenterGap}>
        <Pressable
          onPress={onClose}
          accessibilityLabel="Quitter le quiz"
          style={[
            styles.roundBtn,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <X size={20} color={theme.text} />
        </Pressable>

        <View
          style={[
            styles.progressTrack,
            { flex: 1, backgroundColor: theme.elevated },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${((currentIndex + (validated ? 1 : 0.35)) / total) * 100}%`,
                backgroundColor: streak >= 2 ? '#10B981' : theme.brandViolet,
              },
            ]}
          />
        </View>

        {streak >= 2 && (
          <View style={styles.streakBadge}>
            <Flame size={14} color="#F59E0B" />
            <Text style={styles.streakText}>×{streak}</Text>
          </View>
        )}

        <Text style={[styles.boldSmall, { color: theme.textMuted }]}>
          {currentIndex + 1}/{total}
        </Text>
      </View>

      {/* Animated Question & Options */}
      <Animated.View
        style={{
          gap: 16,
          opacity: questionOpacity,
          transform: [
            { translateX: Animated.add(questionSlide, shakeX) },
            { scale: correctPop },
          ],
        }}
      >
        {/* Question Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border, gap: 8 },
          ]}
        >
          <Text style={[styles.boldSmall, { color: theme.brandAccentText }]}>
            Question {currentIndex + 1} · {quiz.courseTitle}
          </Text>
          <Text style={[styles.questionText, { color: theme.text }]}>
            {currentQuestion.prompt}
          </Text>
        </View>

        {/* Options */}
        <View style={{ gap: 10 }}>
          {currentQuestion.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            const isRightOption = idx === currentQuestion.correctIndex;

            let bg = theme.card;
            let border = theme.border;
            let textColor = theme.text;
            let opacity = 1;

            if (!validated && isSelected) {
              bg = theme.citationHighlightBg;
              border = theme.brandViolet;
            } else if (validated) {
              if (isRightOption) {
                bg = theme.emeraldBg;
                border = '#10B981';
                textColor = theme.emeraldText;
              } else if (isSelected && !isRightOption) {
                bg = theme.redBg;
                border = '#EF4444';
                textColor = theme.redText;
              } else {
                opacity = 0.52;
              }
            }

            return (
              <Pressable
                key={idx}
                disabled={validated}
                onPress={() => {
                  playTap();
                  setSelectedOption(idx);
                }}
                style={({ pressed }) => [
                  styles.optionBtn,
                  {
                    backgroundColor: bg,
                    borderColor: border,
                    borderWidth:
                      (!validated && isSelected) ||
                      (validated && (isRightOption || isSelected))
                        ? 2
                        : 1,
                    opacity,
                    transform: [{ scale: pressed && !validated ? 0.98 : 1 }],
                  },
                ]}
              >
                <View
                  style={[
                    styles.letterBox,
                    {
                      backgroundColor:
                        validated && isRightOption
                          ? '#10B981'
                          : validated && isSelected && !isRightOption
                            ? '#EF4444'
                            : !validated && isSelected
                              ? theme.brandViolet
                              : theme.elevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.boldSmall,
                      {
                        color:
                          (!validated && isSelected) ||
                          (validated && (isRightOption || isSelected))
                            ? '#FFFFFF'
                            : theme.text,
                      },
                    ]}
                  >
                    {OPTION_LETTERS[idx]}
                  </Text>
                </View>
                <Text style={[styles.optionText, { color: textColor }]}>
                  {opt}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>

      {/* Bottom Action or Bouncy Feedback */}
      {!validated ? (
        <Pressable
          disabled={selectedOption === null}
          onPress={handleValidate}
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: theme.brandViolet,
              opacity: selectedOption === null ? 0.4 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            },
          ]}
        >
          <Text style={styles.primaryBtnText}>Valider</Text>
        </Pressable>
      ) : (
        <Animated.View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: isCorrect ? theme.emeraldBg : theme.redBg,
              borderColor: isCorrect ? '#10B981' : '#EF4444',
              opacity: feedbackOpacity,
              transform: [{ translateY: feedbackSlide }],
            },
          ]}
        >
          <View style={styles.feedbackRow}>
            {isCorrect ? (
              <CheckCircle2 size={22} color="#10B981" />
            ) : (
              <XCircle size={22} color="#EF4444" />
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text
                style={[
                  styles.boldMid,
                  { color: isCorrect ? theme.emeraldText : theme.redText },
                ]}
              >
                {isCorrect
                  ? streak >= 2
                    ? `Excellente série ×${streak} !`
                    : 'Bonne réponse !'
                  : 'Réponse incorrecte'}
              </Text>
              <Text
                style={[
                  styles.metaSmall,
                  { color: isCorrect ? theme.emeraldText : theme.redText },
                ]}
              >
                {currentQuestion.explanation}
              </Text>
              <View style={[styles.rowCenterGap, { paddingTop: 2 }]}>
                <AlertCircle
                  size={13}
                  color={isCorrect ? theme.emeraldText : theme.redText}
                />
                <Text
                  style={[
                    styles.microLabel,
                    { color: isCorrect ? theme.emeraldText : theme.redText },
                  ]}
                >
                  Source : {currentQuestion.sourceLabel}
                </Text>
              </View>
            </View>
          </View>

          <Pressable
            disabled={submitting}
            onPress={() => void handleContinue()}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: isCorrect ? '#059669' : '#DC2626',
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            {submitting && <ActivityIndicator size="small" color="#FFFFFF" />}
            <Text style={styles.primaryBtnText}>
              {currentIndex + 1 < total ? 'Continuer' : 'Voir mon résultat'}
            </Text>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 18 },
  card: { borderRadius: 16, borderWidth: 1, padding: 18 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowCenterGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
  },
  streakText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F59E0B',
  },
  trophyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
  },
  trophyText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F59E0B',
  },
  titleMd: { fontSize: 19, fontWeight: '700' },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  questionText: { fontSize: 18, fontWeight: '700', lineHeight: 25 },
  boldMid: { fontSize: 14, fontWeight: '600' },
  boldSmall: { fontSize: 12, fontWeight: '600' },
  metaSmall: { fontSize: 12, lineHeight: 18 },
  microMuted: { fontSize: 11 },
  microLabel: { fontSize: 11, fontWeight: '600' },
  optionBtn: {
    minHeight: 56,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  letterBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
  },
  primaryBtn: {
    minHeight: 50,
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
  outlineBtn: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  scoreCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  scoreCircle: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNumber: {
    fontSize: 30,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  wrongCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  wrongPill: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
  },
  wrongPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  weakChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
});
