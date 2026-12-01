import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  X,
  XCircle,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../lib/api';
import type { AppTheme } from '../theme';
import type { QuizSession } from '../types/memorix';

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
  const [submitting, setSubmitting] = useState(false);
  const [completedQuiz, setCompletedQuiz] = useState<QuizSession | null>(
    quiz.scoreObtained !== null ? quiz : null
  );

  const currentQuestion = quiz.questions[currentIndex];
  const total = quiz.questions.length;

  const handleValidate = () => {
    if (selectedOption === null || !currentQuestion) return;
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: selectedOption }));
    setValidated(true);
  };

  const handleContinue = async () => {
    if (currentIndex + 1 < total) {
      setCurrentIndex((i) => i + 1);
      setSelectedOption(null);
      setValidated(false);
      return;
    }

    setSubmitting(true);
    try {
      if (offline) {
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
        const localDone: QuizSession = {
          ...quiz,
          scoreObtained: correct,
          weakNotions: Array.from(weak),
          corrections,
        };
        setCompletedQuiz(localDone);
        onCompleted(localDone);
      } else {
        const res = await api.submitQuiz(quiz.id, answers);
        setCompletedQuiz(res.quiz);
        onCompleted(res.quiz);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Result & Detailed Correction Screen
  if (completedQuiz) {
    const score = completedQuiz.scoreObtained ?? 0;
    const ratio = score / Math.max(1, completedQuiz.questions.length);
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
          <View style={[styles.scoreCircle, { borderColor: ringColor }]}>
            <Text style={[styles.scoreNumber, { color: ringColor }]}>
              {score}/{completedQuiz.questions.length}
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
            {completedQuiz.courseTitle} · maîtrise mise à jour
          </Text>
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
            onPress={onViewRecommendations}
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
      {/* Progress Header */}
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
                width: `${((currentIndex + 1) / total) * 100}%`,
                backgroundColor: theme.brandViolet,
              },
            ]}
          />
        </View>

        <Text style={[styles.boldSmall, { color: theme.textMuted }]}>
          {currentIndex + 1}/{total}
        </Text>
      </View>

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
              opacity = 0.55;
            }
          }

          return (
            <Pressable
              key={idx}
              disabled={validated}
              onPress={() => setSelectedOption(idx)}
              style={[
                styles.optionBtn,
                {
                  backgroundColor: bg,
                  borderColor: border,
                  borderWidth: !validated && isSelected ? 2 : 1,
                  opacity,
                },
              ]}
            >
              <View
                style={[
                  styles.letterBox,
                  { backgroundColor: theme.elevated },
                ]}
              >
                <Text style={[styles.boldSmall, { color: theme.text }]}>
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

      {/* Bottom Action or Feedback */}
      {!validated ? (
        <Pressable
          disabled={selectedOption === null}
          onPress={handleValidate}
          style={[
            styles.primaryBtn,
            {
              backgroundColor: theme.brandViolet,
              opacity: selectedOption === null ? 0.4 : 1,
            },
          ]}
        >
          <Text style={styles.primaryBtnText}>Valider</Text>
        </Pressable>
      ) : (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: isCorrect ? theme.emeraldBg : theme.redBg,
              borderColor: isCorrect ? '#10B981' : '#EF4444',
            },
          ]}
        >
          <View style={styles.feedbackRow}>
            {isCorrect ? (
              <CheckCircle2 size={20} color="#10B981" />
            ) : (
              <XCircle size={20} color="#EF4444" />
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text
                style={[
                  styles.boldMid,
                  { color: isCorrect ? theme.emeraldText : theme.redText },
                ]}
              >
                {isCorrect ? 'Bonne réponse !' : 'Réponse incorrecte'}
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
            style={[
              styles.primaryBtn,
              { backgroundColor: isCorrect ? '#059669' : '#DC2626' },
            ]}
          >
            {submitting && <ActivityIndicator size="small" color="#FFFFFF" />}
            <Text style={styles.primaryBtnText}>
              {currentIndex + 1 < total ? 'Continuer' : 'Voir mon résultat'}
            </Text>
          </Pressable>
        </View>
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
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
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
  },
  scoreCircle: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 4,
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
