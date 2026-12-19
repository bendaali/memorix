import { ArrowRight, BookOpen, Network, Zap } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { AppTheme } from '../theme';
import type { MasteryNode, ProgressionPayload } from '../types/memorix';

interface Props {
  data: ProgressionPayload;
  theme: AppTheme;
  selectedId?: string;
  onSelect: (id: string) => void;
  onQuiz: (courseId: string, tags: string[]) => void;
  onOpen: (courseId: string) => void;
}

const HEIGHT = 54;
const GAP = 34;
const LEVELS = { maitrise: 'Maîtrisé', moyen: 'Moyen', faible: 'Faible' };

function palette(theme: AppTheme, level: MasteryNode['level']) {
  if (level === 'maitrise') return [theme.emeraldBg, theme.emeraldText, theme.emerald];
  if (level === 'moyen') return [theme.amberBg, theme.amberText, theme.amber];
  return [theme.redBg, theme.redText, theme.red];
}

export function KnowledgeGraph({ data, theme, selectedId, onSelect, onQuiz, onOpen }: Props) {
  const [frameWidth, setFrameWidth] = useState(320);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const all = data.graphNodes;
  const selected = all.find(n => n.id === selectedId) ??
    data.weakNotions.find(n => n.courseId === data.recommendations[0]?.courseId) ??
    data.weakNotions[0] ?? all[0];
  const courseIds = [...new Set(all.map(n => n.courseId))];
  const title = (id: string) => data.courseTitles?.[id] ??
    data.subjects.find(s => s.id === all.find(n => n.courseId === id)?.subjectId)?.name ?? 'Cours';
  const nodes = all.filter(n => n.courseId === selected?.courseId);
  const rows = [...new Set(nodes.map(n => n.tier))].sort((a, b) => a - b)
    .map(tier => nodes.filter(n => n.tier === tier));
  const columns = Math.max(1, ...rows.map(row => row.length));
  const width = Math.max(frameWidth, columns * 100 + 8);
  const nodeWidth = Math.min(144, (width - 8) / columns - 8);
  const height = rows.length * (HEIGHT + GAP) + 16;
  const positions = new Map<string, { x: number; y: number }>();
  rows.forEach((row, r) => row.forEach((n, i) => {
    positions.set(n.id, { x: (i + 0.5) * width / row.length, y: 8 + GAP + r * (HEIGHT + GAP) });
  }));
  const selectedX = positions.get(selected?.id)?.x ?? 0;
  useEffect(() => {
    scroller.current?.scrollTo({ x: Math.max(0, selectedX - frameWidth / 2), animated: false });
  }, [selected?.id, selectedX, frameWidth]);

  const muted = [styles.small, { color: theme.textMuted }];
  const parents = nodes.filter(n => selected.parentIds.includes(n.id));
  const children = nodes.filter(n => n.parentIds.includes(selected.id));
  const relations = (label: string, list: MasteryNode[]) => list.length > 0 && (
    <View style={styles.row}>
      <Text style={muted}>{label}</Text>
      {list.map(n => (
        <Pressable key={n.id} accessibilityRole="button" onPress={() => onSelect(n.id)}
          style={[styles.chip, { backgroundColor: theme.brandTintBg }]}>
          <Text style={[styles.label, { color: theme.brandAccentText }]}>{n.label}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.row}>
        <Network size={18} color={theme.brandAccentText} />
        <Text style={[styles.heading, { color: theme.text }]}>Graphe de maîtrise</Text>
      </View>
      {!selected ? (
        <Text style={muted}>Importez un document ou une note dans un cours pour faire apparaître ses notions ici.</Text>
      ) : (
        <>
          <View style={styles.row}>
            {courseIds.map(id => {
              const active = id === selected.courseId;
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: active }}
                  onPress={() => onSelect((data.weakNotions.find(n => n.courseId === id) ??
                    all.find(n => n.courseId === id)!).id)}
                  style={[styles.course, { backgroundColor: active ? theme.brandViolet : theme.elevated }]}>
                  <Text style={[styles.label, { color: active ? '#fff' : theme.textSecondary }]}>{title(id)}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.row}>
            {(Object.keys(LEVELS) as MasteryNode['level'][]).map(level => (
              <View key={level} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: palette(theme, level)[2] }]} />
                <Text style={muted}>{LEVELS[level]}</Text>
              </View>
            ))}
          </View>
          <View onLayout={e => setFrameWidth(e.nativeEvent.layout.width)}
            style={[styles.frame, { backgroundColor: theme.surface }]}>
            <Text style={[styles.label, { color: theme.textSecondary, textAlign: 'center', paddingHorizontal: 8 }]}>
              {title(selected.courseId)}
            </Text>
            <ScrollView horizontal ref={scroller} showsHorizontalScrollIndicator={width > frameWidth}>
              <View style={{ width, height }}>
                <Svg width={width} height={height}>
                  {nodes.map(n => {
                    const end = positions.get(n.id)!;
                    return (n.parentIds.length ? n.parentIds : ['']).map(pid => {
                      const p = positions.get(pid);
                      const x = p?.x ?? width / 2;
                      const y = p ? p.y + HEIGHT : 0;
                      const mid = (y + end.y) / 2;
                      const active = selected.id === n.id || selected.id === pid;
                      return (
                        <Path key={n.id + pid}
                          d={`M${x} ${y} C${x} ${mid}, ${end.x} ${mid}, ${end.x} ${end.y} m-4 -6 l4 6 l4 -6`}
                          fill="none" stroke={active ? theme.brandAccentText : theme.textMuted}
                          opacity={active ? 1 : 0.52} strokeWidth={active ? 2.2 : 1.4} />
                      );
                    });
                  })}
                </Svg>
                {nodes.map(n => {
                  const pos = positions.get(n.id)!;
                  const [bg, fg, line] = palette(theme, n.level);
                  const active = selected.id === n.id;
                  return (
                    <Pressable key={n.id} onPress={() => onSelect(n.id)} accessibilityRole="button"
                      accessibilityLabel={`${n.label}, ${LEVELS[n.level]}, ${n.masteryPercent} %`}
                      accessibilityState={{ selected: active }}
                      style={[styles.node, { width: nodeWidth, top: pos.y, left: pos.x - nodeWidth / 2,
                        backgroundColor: bg, borderColor: active ? theme.brandAccentText : line,
                        borderWidth: active ? 2.5 : 1 }]}>
                      <Text numberOfLines={1} style={[styles.label, { color: fg, maxWidth: '100%' }]}>{n.label}</Text>
                      <Text style={[styles.small, { color: fg }]}>{n.masteryPercent} %</Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
          <Text style={muted}>
            {nodes.length} notions · Les flèches relient les bases aux notions qui en dépendent.
            {width > frameWidth ? ' Faites défiler horizontalement.' : ''}
          </Text>
          <View style={[styles.detail, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.row}>
              <Text style={[styles.heading, { color: theme.text, flex: 1 }]}>{selected.fullTitle}</Text>
              <Text style={[styles.label, { color: palette(theme, selected.level)[1] }]}>
                {LEVELS[selected.level]} · {selected.masteryPercent} %
              </Text>
            </View>
            <Text style={[styles.definition, { color: theme.textSecondary }]}>{selected.definition}</Text>
            {relations('Prérequis', parents)}
            {relations('Pour aller plus loin', children)}
            {selected.seenIn.map(source => (
              <View key={source} style={styles.row}>
                <BookOpen size={14} color={theme.textMuted} />
                <Text style={[muted, { flex: 1 }]}>{source}</Text>
              </View>
            ))}
            <View style={styles.row}>
              <Pressable accessibilityRole="button" onPress={() => onQuiz(selected.courseId, [selected.label])}
                style={[styles.action, { backgroundColor: theme.brandViolet }]}>
                <Zap size={15} color="#fff" />
                <Text style={[styles.label, { color: '#fff' }]}>Quiz ciblé</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => onOpen(selected.courseId)}
                style={[styles.action, { backgroundColor: theme.elevated }]}>
                <Text style={[styles.label, { color: theme.text }]}>Voir le cours</Text>
                <ArrowRight size={14} color={theme.text} />
              </Pressable>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 14, borderRadius: 18, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  heading: { fontWeight: '700', fontSize: 16 },
  small: { fontSize: 12, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: '700' },
  course: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, maxWidth: '100%' },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, maxWidth: '100%' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  frame: { borderRadius: 14, paddingTop: 14, overflow: 'hidden' },
  node: { position: 'absolute', height: HEIGHT, borderRadius: 12, gap: 3,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  detail: { padding: 14, borderRadius: 14, gap: 11, borderWidth: 1 },
  definition: { fontSize: 14, lineHeight: 21 },
  action: { flex: 1, minHeight: 44, borderRadius: 12, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 5 },
});
