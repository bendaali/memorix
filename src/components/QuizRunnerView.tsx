import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Flame,
  Loader2,
  Sparkles,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  playCorrect,
  playQuizComplete,
  playTap,
  playWhoosh,
  playWrong,
} from '../lib/sound';
import type { QuizSession } from '../types/memorix';
import {
  AnimatedNumber,
  ConfettiBurst,
  FloatingRewardToast,
  SparklePop,
} from './Effects';

interface QuizRunnerViewProps {
  quiz: QuizSession;
  offline: boolean;
  onClose: () => void;
  onCompleted: (completedQuiz: QuizSession) => void;
  onViewRecommendations: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function QuizRunnerView({
  quiz,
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
  const [streak, setStreak] = useState(0);
  const [rewardToast, setRewardToast] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const [completedQuiz, setCompletedQuiz] = useState<QuizSession | null>(
    quiz.scoreObtained !== null ? quiz : null
  );

  const currentQuestion = quiz.questions[currentIndex];
  const total = quiz.questions.length;

  useEffect(() => {
    if (!rewardToast) return;
    const timer = setTimeout(() => setRewardToast(null), 1050);
    return () => clearTimeout(timer);
  }, [rewardToast]);

  const handleSelectOption = (idx: number) => {
    if (validated) return;
    playTap();
    setSelectedOption(idx);
  };

  const handleValidate = () => {
    if (selectedOption === null || !currentQuestion) return;
    const nextAnswers = { ...answers, [currentQuestion.id]: selectedOption };
    setAnswers(nextAnswers);
    setValidated(true);

    const right = selectedOption === currentQuestion.correctIndex;
    if (right) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      playCorrect(nextStreak);
      const xp = nextStreak >= 3 ? 15 : 10;
      setRewardToast({
        id: Date.now(),
        text:
          nextStreak >= 2
            ? `+${xp} XP · Série ×${nextStreak} !`
            : `+${xp} XP · Excellent !`,
      });
    } else {
      setStreak(0);
      playWrong();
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

    // Final submission
    setSubmitting(true);
    try {
      let finished: QuizSession;
      if (offline) {
        finished = buildLocalCompletion();
      } else {
        try {
          const res = await api.submitQuiz(quiz.id, answers);
          finished = res.quiz;
        } catch {
          finished = buildLocalCompletion();
        }
      }

      const finalScore = finished.scoreObtained ?? 0;
      const ratio = finalScore / Math.max(1, finished.questions.length);
      playQuizComplete(ratio);
      setCompletedQuiz(finished);
      onCompleted(finished);
    } finally {
      setSubmitting(false);
    }
  };

  // Result & Detailed Celebration Screen
  if (completedQuiz) {
    const score = completedQuiz.scoreObtained ?? 0;
    const qTotal = Math.max(1, completedQuiz.questions.length);
    const ratio = score / qTotal;
    const wrongItems = completedQuiz.corrections.filter((c) => !c.isCorrect);
    const ringRadius = 52;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringStrokeColor =
      ratio >= 0.7 ? '#10B981' : ratio >= 0.4 ? '#F59E0B' : '#EF4444';

    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="max-w-xl mx-auto flex flex-col gap-6 py-2"
      >
        <ConfettiBurst active={ratio >= 0.5} count={ratio >= 0.8 ? 44 : 26} />

        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Résultat du quiz</h1>
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => {
              playTap();
              onClose();
            }}
            aria-label="Fermer"
            className="w-11 h-11 rounded-full bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 340, damping: 24 }}
          className="relative overflow-hidden rounded-3xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-7 flex flex-col items-center text-center gap-3.5 shadow-xl shadow-slate-950/10"
        >
          {/* Animated Trophy / Star Emblem */}
          <motion.div
            initial={{ scale: 0, rotate: -18 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 16,
              delay: 0.1,
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold ${
              ratio >= 0.8
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : ratio >= 0.5
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'bg-violet-500/15 text-brand-violet dark:text-brand-lilac'
            }`}
          >
            {ratio >= 0.7 ? (
              <Trophy className="w-3.5 h-3.5" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {ratio >= 0.8
                ? 'Score exceptionnel !'
                : ratio >= 0.5
                  ? 'Belle progression !'
                  : 'Session enregistrée'}
            </span>
          </motion.div>

          {/* Animated Circular Progress Ring */}
          <div className="relative w-32 h-32 flex items-center justify-center">
            <svg
              className="w-32 h-32 -rotate-90"
              viewBox="0 0 120 120"
              aria-hidden="true"
            >
              <circle
                cx="60"
                cy="60"
                r={ringRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-slate-100 dark:text-slate-800"
              />
              <motion.circle
                cx="60"
                cy="60"
                r={ringRadius}
                fill="none"
                stroke={ringStrokeColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                initial={{ strokeDashoffset: ringCircumference }}
                animate={{
                  strokeDashoffset: ringCircumference * (1 - ratio),
                }}
                transition={{
                  duration: 0.9,
                  delay: 0.15,
                  ease: [0.16, 1, 0.3, 1],
                }}
              />
            </svg>
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{
                type: 'spring',
                stiffness: 380,
                damping: 18,
                delay: 0.2,
              }}
              className="absolute inset-0 flex items-center justify-center text-3xl font-extrabold tabular-nums"
              style={{ color: ringStrokeColor }}
            >
              <AnimatedNumber value={score} durationMs={650} />/{qTotal}
            </motion.div>
          </div>

          <motion.h2
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="text-2xl font-extrabold"
          >
            {ratio >= 0.8
              ? 'Très bien !'
              : ratio >= 0.5
                ? 'Bon effort, continuez !'
                : 'Notions à consolider'}
          </motion.h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {completedQuiz.courseTitle} · maîtrise mise à jour · +
            {Math.max(15, score * 10)} XP gagnés
          </p>
        </motion.div>

        {wrongItems.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold">Correction détaillée</h3>
            {wrongItems.map((item, idx) => (
              <motion.div
                key={item.questionId}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 + idx * 0.06 }}
                className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 p-4 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-semibold">
                    Incorrecte · {item.notionTag}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.sourceLabel}
                  </span>
                </div>
                <p className="text-sm font-semibold">{item.prompt}</p>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {item.explanation}
                </p>
              </motion.div>
            ))}
          </div>
        )}

        {completedQuiz.weakNotions.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Notions à revoir
            </span>
            <div className="flex flex-wrap gap-2">
              {completedQuiz.weakNotions.map((notion, idx) => (
                <motion.span
                  key={notion}
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.35 + idx * 0.05 }}
                  className="px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-semibold"
                >
                  {notion}
                </motion.span>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <motion.button
            type="button"
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              playTap();
              onViewRecommendations();
            }}
            className="btn-tactile flex-1 min-h-[48px] rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <span>Voir mes recommandations</span>
            <ChevronRight className="w-4 h-4" />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              playTap();
              onClose();
            }}
            className="min-h-[48px] px-6 rounded-2xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
          >
            Terminer
          </motion.button>
        </div>
      </motion.div>
    );
  }

  if (!currentQuestion) return null;
  const isCorrect = selectedOption === currentQuestion.correctIndex;
  const progressRatio = ((currentIndex + (validated ? 1 : 0.2)) / total) * 100;

  return (
    <div className="max-w-xl mx-auto flex flex-col justify-between min-h-[76vh] gap-6">
      <FloatingRewardToast reward={rewardToast} />

      <div className="flex flex-col gap-5">
        {/* Progress Header */}
        <div className="flex items-center justify-between gap-3.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => {
              playTap();
              onClose();
            }}
            aria-label="Quitter le quiz"
            className="w-11 h-11 rounded-full bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </motion.button>

          <div className="flex-1 h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden p-0.5">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-brand-violet via-violet-500 to-emerald-400 relative overflow-hidden"
              initial={false}
              animate={{ width: `${Math.min(100, progressRatio)}%` }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-1 top-0.5 h-1 rounded-full bg-white/30"
              />
            </motion.div>
          </div>

          <AnimatePresence mode="popLayout">
            {streak >= 2 && (
              <motion.span
                key={streak}
                initial={{ scale: 0.5, opacity: 0, rotate: -10 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 460, damping: 18 }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs font-extrabold tabular-nums shrink-0"
              >
                <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                <span>×{streak}</span>
              </motion.span>
            )}
          </AnimatePresence>

          <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {currentIndex + 1}/{total}
          </span>
        </div>

        {/* Animated Question & Options Block */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentQuestion.id}
            initial={{ opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -32 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="flex flex-col gap-5"
          >
            {/* Question Card */}
            <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <span className="text-xs font-semibold text-brand-violet dark:text-brand-lilac">
                Question {currentIndex + 1} · {quiz.courseTitle}
              </span>
              <h2 className="text-lg sm:text-xl font-bold mt-2 leading-snug text-balance">
                {currentQuestion.prompt}
              </h2>
            </div>

            {/* Options */}
            <div className="flex flex-col gap-3">
              {currentQuestion.options.map((opt, idx) => {
                const isSelected = selectedOption === idx;
                const isRightOption = idx === currentQuestion.correctIndex;
                const shouldBounce = validated && isRightOption;
                const shouldShake = validated && isSelected && !isRightOption;

                let cardClasses =
                  'bg-white dark:bg-night-card border-slate-200 dark:border-slate-800 hover:border-brand-lilac';
                if (!validated && isSelected) {
                  cardClasses =
                    'bg-violet-50 dark:bg-[#2E1065] border-brand-violet ring-2 ring-brand-violet/30';
                } else if (validated) {
                  if (isRightOption) {
                    cardClasses =
                      'bg-emerald-50 dark:bg-[#052E16] border-emerald-500 text-emerald-950 dark:text-emerald-100 shadow-md shadow-emerald-500/15';
                  } else if (isSelected && !isRightOption) {
                    cardClasses =
                      'bg-red-50 dark:bg-[#3F1212] border-red-500 text-red-950 dark:text-red-100';
                  } else {
                    cardClasses =
                      'bg-white dark:bg-night-card border-slate-200 dark:border-slate-800 opacity-55';
                  }
                }

                return (
                  <motion.button
                    key={idx}
                    type="button"
                    disabled={validated}
                    onClick={() => handleSelectOption(idx)}
                    initial={{ opacity: 0, y: 10 }}
                    animate={
                      shouldShake
                        ? {
                            opacity: 1,
                            y: 0,
                            x: [0, -9, 9, -6, 6, -3, 3, 0],
                          }
                        : shouldBounce
                          ? { opacity: 1, y: 0, scale: [1, 1.035, 1] }
                          : { opacity: 1, y: 0, x: 0, scale: 1 }
                    }
                    whileHover={!validated ? { scale: 1.012 } : undefined}
                    whileTap={!validated ? { scale: 0.98 } : undefined}
                    transition={
                      shouldShake
                        ? { duration: 0.42 }
                        : shouldBounce
                          ? { duration: 0.36, ease: [0.16, 1, 0.3, 1] }
                          : {
                              duration: 0.22,
                              delay: idx * 0.04,
                              ease: [0.16, 1, 0.3, 1],
                            }
                    }
                    className={`relative min-h-[56px] p-4 rounded-2xl border-2 flex items-center gap-3.5 text-left transition-colors ${cardClasses}`}
                  >
                    <span
                      className={`relative w-8 h-8 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${
                        validated && isRightOption
                          ? 'bg-emerald-500 text-white'
                          : validated && isSelected && !isRightOption
                            ? 'bg-red-500 text-white'
                            : !validated && isSelected
                              ? 'bg-brand-violet text-white'
                              : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {validated && isRightOption && (
                        <SparklePop triggerKey={`${currentQuestion.id}-ok`} />
                      )}
                      {OPTION_LETTERS[idx]}
                    </span>
                    <span className="text-sm font-medium flex-1">{opt}</span>
                    {validated && isRightOption && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    )}
                    {validated && isSelected && !isRightOption && (
                      <XCircle className="w-5 h-5 text-red-500 shrink-0" />
                    )}
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Action or Bouncy Immediate Feedback Panel */}
      <AnimatePresence mode="wait">
        {!validated ? (
          <motion.button
            key="validate-btn"
            type="button"
            disabled={selectedOption === null}
            onClick={handleValidate}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            whileTap={selectedOption !== null ? { scale: 0.98 } : undefined}
            className="btn-tactile min-h-[52px] w-full rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white font-bold text-sm disabled:opacity-40"
          >
            Valider
          </motion.button>
        ) : (
          <motion.div
            key="feedback-drawer"
            role="status"
            initial={{ opacity: 0, y: 36, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 400, damping: 26 }}
            className={`rounded-2xl p-5 border-2 flex flex-col gap-3 shadow-lg ${
              isCorrect
                ? 'bg-emerald-50 dark:bg-[#052E16] border-emerald-500 text-emerald-950 dark:text-emerald-100 shadow-emerald-500/15'
                : 'bg-red-50 dark:bg-[#3F1212] border-red-500 text-red-950 dark:text-red-100 shadow-red-500/15'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <motion.div
                initial={{ scale: 0, rotate: isCorrect ? -25 : 20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                className="shrink-0 mt-0.5"
              >
                {isCorrect ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                ) : (
                  <XCircle className="w-6 h-6 text-red-500" />
                )}
              </motion.div>
              <div className="flex flex-col gap-1">
                <span className="text-sm font-extrabold">
                  {isCorrect
                    ? streak >= 3
                      ? `Incroyable ! Série de ${streak} bonnes réponses !`
                      : 'Bonne réponse !'
                    : 'Réponse incorrecte'}
                </span>
                <p className="text-xs leading-relaxed opacity-90">
                  {currentQuestion.explanation}
                </p>
                <span className="text-[11px] font-semibold flex items-center gap-1 pt-0.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Source : {currentQuestion.sourceLabel}</span>
                </span>
              </div>
            </div>

            <motion.button
              type="button"
              disabled={submitting}
              whileTap={{ scale: 0.98 }}
              onClick={() => void handleContinue()}
              className={`btn-tactile min-h-[48px] w-full rounded-2xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 ${
                isCorrect
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-red-600 hover:bg-red-500'
              }`}
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {currentIndex + 1 < total ? 'Continuer' : 'Voir mon résultat'}
              </span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
