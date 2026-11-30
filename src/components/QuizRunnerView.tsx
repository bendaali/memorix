import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Loader2,
  X,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import type { QuizSession } from '../types/memorix';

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

    // Final submission
    setSubmitting(true);
    try {
      if (offline) {
        // Compute offline local result cleanly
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

    return (
      <div className="max-w-xl mx-auto flex flex-col gap-6 py-2">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Résultat du quiz</h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-11 h-11 rounded-full bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-3xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center text-center gap-3">
          <div
            className={`w-28 h-28 rounded-full border-4 flex items-center justify-center text-3xl font-bold tabular-nums ${
              ratio >= 0.7
                ? 'border-emerald-500 text-emerald-500'
                : ratio >= 0.4
                  ? 'border-amber-500 text-amber-500'
                  : 'border-red-500 text-red-500'
            }`}
          >
            {score}/{completedQuiz.questions.length}
          </div>
          <h2 className="text-xl font-bold">
            {ratio >= 0.8
              ? 'Très bien !'
              : ratio >= 0.5
                ? 'Bon effort, continuez !'
                : 'Notions à consolider'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {completedQuiz.courseTitle} · maîtrise mise à jour
          </p>
        </div>

        {wrongItems.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold">Correction détaillée</h3>
            {wrongItems.map((item) => (
              <div
                key={item.questionId}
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
              </div>
            ))}
          </div>
        )}

        {completedQuiz.weakNotions.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Notions à revoir
            </span>
            <div className="flex flex-wrap gap-2">
              {completedQuiz.weakNotions.map((notion) => (
                <span
                  key={notion}
                  className="px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-semibold"
                >
                  {notion}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onViewRecommendations}
            className="flex-1 min-h-[48px] rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <span>Voir mes recommandations</span>
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-6 rounded-2xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
          >
            Terminer
          </button>
        </div>
      </div>
    );
  }

  if (!currentQuestion) return null;
  const isCorrect = selectedOption === currentQuestion.correctIndex;

  return (
    <div className="max-w-xl mx-auto flex flex-col justify-between min-h-[76vh] gap-6">
      <div className="flex flex-col gap-5">
        {/* Progress Header */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onClose}
            aria-label="Quitter le quiz"
            className="w-11 h-11 rounded-full bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-brand-violet transition-all duration-200"
              style={{ width: `${((currentIndex + 1) / total) * 100}%` }}
            />
          </div>

          <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
            {currentIndex + 1}/{total}
          </span>
        </div>

        {/* Question Card */}
        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5">
          <span className="text-xs font-semibold text-brand-violet dark:text-brand-lilac">
            Question {currentIndex + 1} · {quiz.courseTitle}
          </span>
          <h2 className="text-lg sm:text-xl font-bold mt-2 leading-snug">
            {currentQuestion.prompt}
          </h2>
        </div>

        {/* Options */}
        <div className="flex flex-col gap-3">
          {currentQuestion.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            const isRightOption = idx === currentQuestion.correctIndex;

            let cardClasses =
              'bg-white dark:bg-night-card border-slate-200 dark:border-slate-800 hover:border-brand-lilac';
            if (!validated && isSelected) {
              cardClasses =
                'bg-violet-50 dark:bg-[#2E1065] border-brand-violet ring-2 ring-brand-violet/30';
            } else if (validated) {
              if (isRightOption) {
                cardClasses =
                  'bg-emerald-50 dark:bg-[#052E16] border-emerald-500 text-emerald-950 dark:text-emerald-100';
              } else if (isSelected && !isRightOption) {
                cardClasses =
                  'bg-red-50 dark:bg-[#3F1212] border-red-500 text-red-950 dark:text-red-100';
              } else {
                cardClasses =
                  'bg-white dark:bg-night-card border-slate-200 dark:border-slate-800 opacity-60';
              }
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={validated}
                onClick={() => setSelectedOption(idx)}
                className={`min-h-[56px] p-4 rounded-2xl border flex items-center gap-3.5 text-left transition-all ${cardClasses}`}
              >
                <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center justify-center shrink-0">
                  {OPTION_LETTERS[idx]}
                </span>
                <span className="text-sm font-medium flex-1">{opt}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Action or Immediate Feedback Panel */}
      {!validated ? (
        <button
          type="button"
          disabled={selectedOption === null}
          onClick={handleValidate}
          className="min-h-[52px] w-full rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white font-semibold text-sm disabled:opacity-40 transition-colors"
        >
          Valider
        </button>
      ) : (
        <div
          role="status"
          className={`rounded-2xl p-5 border flex flex-col gap-3 ${
            isCorrect
              ? 'bg-emerald-50 dark:bg-[#052E16] border-emerald-500 text-emerald-950 dark:text-emerald-100'
              : 'bg-red-50 dark:bg-[#3F1212] border-red-500 text-red-950 dark:text-red-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {isCorrect ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            )}
            <div className="flex flex-col gap-1">
              <span className="text-sm font-bold">
                {isCorrect ? 'Bonne réponse !' : 'Réponse incorrecte'}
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

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleContinue()}
            className={`min-h-[48px] w-full rounded-2xl text-white font-semibold text-sm inline-flex items-center justify-center gap-2 ${
              isCorrect
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-red-600 hover:bg-red-500'
            }`}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{currentIndex + 1 < total ? 'Continuer' : 'Voir mon résultat'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
