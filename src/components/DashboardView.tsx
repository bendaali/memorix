import {
  BookOpen,
  Brain,
  Calculator,
  ChevronRight,
  Database,
  Network,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react';
import type { DashboardPayload, Subject } from '../types/memorix';

interface DashboardViewProps {
  data: DashboardPayload;
  offline: boolean;
  onOpenSubject: (subjectId: string) => void;
  onOpenCapture: () => void;
  onStartTargetedQuiz: (courseId: string) => void;
  onOpenProgression: () => void;
}

export function SubjectIcon({
  name,
  color,
}: {
  name: Subject['iconName'];
  color: string;
}) {
  const style = { color };
  switch (name) {
    case 'network':
      return <Network className="w-5 h-5" style={style} />;
    case 'database':
      return <Database className="w-5 h-5" style={style} />;
    case 'calculator':
      return <Calculator className="w-5 h-5" style={style} />;
    case 'brain':
      return <Brain className="w-5 h-5" style={style} />;
    default:
      return <BookOpen className="w-5 h-5" style={style} />;
  }
}

export function DashboardView({
  data,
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
        const y = height - (Math.min(100, Math.max(0, p.score)) / 100) * (height - 8) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  if (!hasCourses) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Bonjour, {firstName}
          </p>
          <h1 className="text-2xl font-bold tracking-tight mt-0.5">
            Prêt à apprendre ?
          </h1>
        </div>

        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-8 sm:p-12 flex flex-col items-center text-center max-w-xl mx-auto w-full">
          <div className="w-24 h-24 rounded-full bg-brand-violet/15 border border-brand-violet/30 flex items-center justify-center mb-6">
            <BookOpen className="w-10 h-10 text-brand-violet dark:text-brand-lilac" />
          </div>
          <h2 className="text-xl font-bold mb-2">Aucun cours pour l&apos;instant</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm mb-6">
            Importez un PDF, une photo de tableau ou une note vocale pour démarrer vos révisions guidées par l&apos;IA.
          </p>
          <button
            type="button"
            disabled={offline}
            onClick={onOpenCapture}
            className="min-h-[48px] px-6 py-3 rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <Plus className="w-5 h-5" />
            <span>Importer mon premier cours</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Bonjour, {firstName} · {user.studyLevel}
          </p>
          <h1 className="text-2xl font-bold tracking-tight mt-0.5 text-balance">
            Prêt à apprendre ?
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenProgression}
          className="hidden sm:inline-flex min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-brand-lilac items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Voir le graphe de maîtrise</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Hero Row: Global Mastery + Next Targeted Revision */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <button
          type="button"
          onClick={onOpenProgression}
          className="lg:col-span-7 text-left rounded-2xl bg-gradient-to-br from-[#6D28D9] to-[#4C1D95] text-white p-6 flex items-center justify-between gap-6 shadow-lg shadow-brand-violet/20 hover:brightness-105 transition-all"
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-violet-200">
              Maîtrise globale
            </span>
            <div className="text-4xl font-bold tabular-nums tracking-tight">
              {user.globalMastery}%
            </div>
            <span className="text-xs text-violet-200/90">
              {user.coursesCount} cours · {user.quizzesCount} quiz complétés
            </span>
          </div>
          <div className="flex flex-col items-end gap-2 shrink-0">
            <svg
              viewBox="0 0 120 42"
              className="w-32 h-11 overflow-visible"
              aria-hidden="true"
            >
              <polyline
                fill="none"
                stroke="#4ADE80"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            </svg>
            <span className="text-[11px] font-medium text-emerald-300">
              Tendance active
            </span>
          </div>
        </button>

        {nextRevision && (
          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-brand-violet dark:text-brand-lilac text-xs font-semibold mb-1">
                  <Target className="w-4 h-4" />
                  <span>Révision ciblée</span>
                </div>
                <h2 className="text-base font-semibold">{nextRevision.title}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {nextRevision.subtitle}
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                ≈ {nextRevision.durationMinutes} min
              </span>
            </div>
            {nextRevision.courseId && (
              <button
                type="button"
                onClick={() => onStartTargetedQuiz(nextRevision.courseId!)}
                className="min-h-[44px] w-full rounded-2xl bg-slate-900 dark:bg-brand-violet text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-brand-violet-hover inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Lancer le quiz ciblé</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Subjects Grid */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Vos matières</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {subjects.length} matières
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {subjects.map((subject) => (
            <button
              key={subject.id}
              type="button"
              onClick={() => onOpenSubject(subject.id)}
              className="text-left rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4 hover:border-brand-lilac transition-colors min-h-[132px]"
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: `${subject.colorHex}1F` }}
                >
                  <SubjectIcon name={subject.iconName} color={subject.colorHex} />
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {subject.courses.length} cours
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold truncate">
                  {subject.name}
                </span>
                <div className="flex items-center justify-between text-xs">
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: subject.colorHex }}
                  >
                    {subject.masteryRate}% acquis
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${subject.masteryRate}%`,
                      backgroundColor: subject.colorHex,
                    }}
                  />
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
