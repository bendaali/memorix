import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Network,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import type { MasteryNode, ProgressionPayload } from '../types/memorix';

interface ProgressionViewProps {
  data: ProgressionPayload;
  onStartTargetedQuiz: (courseId: string, weakNotions?: string[]) => void;
  onOpenCourse: (courseId: string) => void;
}

export function ProgressionView({
  data,
  onStartTargetedQuiz,
  onOpenCourse,
}: ProgressionViewProps) {
  const [selectedNode, setSelectedNode] = useState<MasteryNode | null>(
    data.graphNodes.find((n) => n.level === 'faible') ||
      data.graphNodes[0] ||
      null
  );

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
        const x = ((idx + 1) / (nodes.length + 1)) * 360;
        map.set(n.id, { x, y });
      });
    });
    return map;
  })();

  const chartPoints = (() => {
    const pts = data.evolution.length > 1 ? data.evolution : [{ label: 'Auj.', score: data.globalMastery }];
    return pts
      .map((p, idx) => {
        const x = 16 + (idx / Math.max(1, pts.length - 1)) * 288;
        const y = 88 - (Math.min(100, Math.max(0, p.score)) / 100) * 72;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  const firstRec = data.recommendations[0];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Progression</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Suivi par matière, graphe de maîtrise et recommandations ciblées
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-semibold tabular-nums">
          <TrendingUp className="w-4 h-4" />
          <span>
            {data.masteryDelta >= 0 ? `+${data.masteryDelta}` : data.masteryDelta}%
          </span>
        </div>
      </div>

      {/* Row 1: Evolution Chart + Per-Subject Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Évolution de la maîtrise</span>
            <span className="text-2xl font-bold text-brand-violet dark:text-brand-lilac tabular-nums">
              {data.globalMastery}%
            </span>
          </div>
          <svg viewBox="0 0 320 100" className="w-full h-28 overflow-visible">
            <polyline
              fill="none"
              stroke="#7C3AED"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={chartPoints}
            />
            {data.evolution.map((pt, idx) => {
              const x = 16 + (idx / Math.max(1, data.evolution.length - 1)) * 288;
              const y = 88 - (Math.min(100, Math.max(0, pt.score)) / 100) * 72;
              return (
                <g key={pt.label + idx}>
                  <circle cx={x} cy={y} r="4.5" fill="#A78BFA" />
                  <text
                    x={x}
                    y="99"
                    textAnchor="middle"
                    className="fill-slate-400 text-[9px]"
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-4">
          <h2 className="text-base font-semibold">Par matière</h2>
          <div className="flex flex-col gap-3">
            {data.subjects.map((subj) => (
              <div key={subj.id} className="flex items-center gap-3">
                <span className="text-xs font-medium w-28 truncate">
                  {subj.name}
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${subj.masteryRate}%`,
                      backgroundColor: subj.colorHex,
                    }}
                  />
                </div>
                <span className="text-xs font-semibold tabular-nums w-10 text-right">
                  {subj.masteryRate}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Interactive Knowledge / Mastery Graph + Weak Notions & Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Interactive Mastery Graph */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-brand-violet dark:text-brand-lilac" />
              <h2 className="text-base font-semibold">Graphe de maîtrise</h2>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1 text-emerald-500">
                <CheckCircle2 className="w-3.5 h-3.5" /> Maîtrisé
              </span>
              <span className="inline-flex items-center gap-1 text-amber-500">
                <Clock className="w-3.5 h-3.5" /> Moyen
              </span>
              <span className="inline-flex items-center gap-1 text-red-500">
                <AlertCircle className="w-3.5 h-3.5" /> Faible
              </span>
            </div>
          </div>

          {data.graphNodes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Importez des cours et complétez un quiz pour construire votre graphe de maîtrise.
            </p>
          ) : (
            <>
              <div className="relative rounded-2xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-3 overflow-x-auto">
                <div className="relative min-w-[340px] h-[340px] mx-auto max-w-[400px]">
                  <svg
                    viewBox="0 0 360 340"
                    className="w-full h-full"
                    aria-hidden="true"
                  >
                    {data.graphNodes.map((node) => {
                      const pos = nodePositions.get(node.id);
                      if (!pos) return null;
                      return node.parentIds.map((pid) => {
                        const pPos = nodePositions.get(pid);
                        if (!pPos) return null;
                        const isHighlight = selectedNode?.id === node.id;
                        return (
                          <path
                            key={`${pid}-${node.id}`}
                            d={`M ${pPos.x} ${pPos.y + 18} C ${pPos.x} ${pPos.y + 44}, ${pos.x} ${pos.y - 44}, ${pos.x} ${pos.y - 18}`}
                            fill="none"
                            stroke={isHighlight ? '#7C3AED' : '#475569'}
                            strokeWidth={isHighlight ? '2.5' : '1.75'}
                            strokeDasharray={node.level === 'faible' ? '4 3' : undefined}
                          />
                        );
                      });
                    })}
                  </svg>

                  {data.graphNodes.map((node) => {
                    const pos = nodePositions.get(node.id);
                    if (!pos) return null;
                    const isSelected = selectedNode?.id === node.id;

                    const badgeStyle =
                      node.level === 'maitrise'
                        ? 'bg-emerald-50 dark:bg-[#052E16] border-emerald-500 text-emerald-900 dark:text-emerald-100'
                        : node.level === 'moyen'
                          ? 'bg-amber-50 dark:bg-[#3A2A0A] border-amber-500 text-amber-900 dark:text-amber-100'
                          : 'bg-red-50 dark:bg-[#3F1212] border-red-500 text-red-900 dark:text-red-100';

                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setSelectedNode(node)}
                        style={{
                          left: `${(pos.x / 360) * 100}%`,
                          top: `${(pos.y / 340) * 100}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className={`absolute min-h-[38px] px-3 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shadow-sm transition-transform hover:scale-105 ${badgeStyle} ${
                          isSelected ? 'ring-2 ring-brand-lilac scale-105' : ''
                        }`}
                      >
                        {node.level === 'maitrise' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                        {node.level === 'moyen' && (
                          <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        {node.level === 'faible' && (
                          <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                        )}
                        <span>{node.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedNode && (
                <div className="rounded-2xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">
                        {selectedNode.fullTitle}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-brand-violet dark:text-brand-lilac">
                        {selectedNode.masteryPercent}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {selectedNode.description} — {selectedNode.definition}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onStartTargetedQuiz(selectedNode.courseId, [selectedNode.label])
                      }
                      className="min-h-[40px] px-3.5 rounded-xl bg-brand-violet text-white text-xs font-semibold whitespace-nowrap"
                    >
                      Quiz ciblé
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCourse(selectedNode.courseId)}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap"
                    >
                      Ouvrir
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Weak Notions & Prioritized Recommendations */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-3">
            <h2 className="text-base font-semibold">Recommandations</h2>
            {data.recommendations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aucune lacune critique détectée pour l&apos;instant.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {data.recommendations.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onOpenCourse(rec.courseId)}
                    className="text-left rounded-xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 hover:border-brand-lilac p-3.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold mb-1 ${
                          rec.priority === 'Prioritaire'
                            ? 'bg-red-600 text-white'
                            : rec.priority === 'Important'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-blue-600 text-white'
                        }`}
                      >
                        {rec.priority}
                      </span>
                      <p className="text-sm font-semibold truncate">
                        {rec.notionName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {rec.sourceLabel}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-brand-violet dark:text-brand-lilac inline-flex items-center gap-0.5 shrink-0">
                      <span>Ouvrir</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </button>
                ))}
              </div>
            )}

            {firstRec && (
              <button
                type="button"
                onClick={() =>
                  onStartTargetedQuiz(
                    firstRec.courseId,
                    data.weakNotions.map((w) => w.label)
                  )
                }
                className="min-h-[48px] w-full rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-2 mt-1"
              >
                <Sparkles className="w-4 h-4" />
                <span>Lancer un quiz sur mes lacunes</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
