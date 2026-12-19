import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  ChevronDown,
  History,
  Mic,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, loadOfflineCache } from '../lib/api';
import { playPop } from '../lib/sound';
import type { AppTheme } from '../theme';
import type { CitationRef, RagSession, Subject } from '../types/memorix';

interface AssistantViewProps {
  subjects: Subject[];
  initialCourseId?: string | null;
  initialPrompt?: string | null;
  theme: AppTheme;
  offline: boolean;
  onOpenCourse: (courseId: string) => void;
}

export function AssistantView({
  subjects,
  initialCourseId,
  initialPrompt,
  theme,
  offline,
  onOpenCourse,
}: AssistantViewProps) {
  const allCourses = subjects.flatMap((s) =>
    s.courses.map((c) => ({ ...c, subjectName: s.name }))
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    initialCourseId || ''
  );
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [sessions, setSessions] = useState<RagSession[]>([]);
  const [question, setQuestion] = useState(initialPrompt || '');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [activeCitation, setActiveCitation] = useState<CitationRef | null>(
    null
  );

  // Voice dictation using expo-audio (Expo SDK 58)
  const [dictating, setDictating] = useState(false);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  useEffect(() => {
    if (initialCourseId) setSelectedCourseId(initialCourseId);
  }, [initialCourseId]);

  useEffect(() => {
    if (initialPrompt) setQuestion(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (offline) {
      void loadOfflineCache().then((cache) => {
        const cached = cache.ragHistory;
        setSessions(
          Array.isArray(cached)
            ? cached.filter((s): s is RagSession => Boolean(s && s.id))
            : []
        );
      });
      return;
    }
    void api
      .ragHistory()
      .then((res) =>
        setSessions(
          Array.isArray(res?.sessions)
            ? res.sessions.filter((s): s is RagSession => Boolean(s && s.id))
            : []
        )
      )
      .catch(() => {});
  }, [offline]);

  const handleAsk = async () => {
    const q = question.trim();
    if (!q || asking || offline) return;

    setAsking(true);
    setError(null);
    try {
      const res = await api.askRag(q, selectedCourseId || null);
      if (res?.session && res.session.id) {
        playPop();
        setSessions((prev) => [
          res.session,
          ...prev.filter((s): s is RagSession => Boolean(s && s.id)),
        ]);
        setQuestion('');
      } else {
        setError("Réponse invalide reçue de l'assistant.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAsking(false);
    }
  };

  const toggleDictation = async () => {
    if (dictating) {
      setDictating(false);
      try {
        await audioRecorder.stop();
        const uri = audioRecorder.uri;
        if (uri) {
          const res = await api.transcribeAudio({
            uri,
            name: 'dictation.m4a',
            type: 'audio/m4a',
          });
          if (res.text) {
            setQuestion((prev) => (prev ? `${prev} ${res.text}` : res.text));
          }
        }
      } catch (err) {
        setError((err as Error).message);
      }
      return;
    }

    try {
      setError(null);
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError('Autorisation microphone requise pour la dictée vocale.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setDictating(true);
    } catch {
      setError('Microphone indisponible pour la dictée vocale.');
    }
  };

  const safeSessions = sessions.filter((s): s is RagSession =>
    Boolean(s && s.id && (!selectedCourseId || s.courseId === selectedCourseId))
  );
  const filteredHistory = safeSessions.filter((s) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      (s.question || '').toLowerCase().includes(q) ||
      (s.answer || '').toLowerCase().includes(q) ||
      (s.courseTitle || '').toLowerCase().includes(q)
    );
  });

  const selectedCourseObj = allCourses.find((c) => c.id === selectedCourseId);

  // Source Citée Screen
  if (activeCitation) {
    return (
      <View style={styles.container}>
        <View
          style={[
            styles.sourceHeader,
            { borderBottomColor: theme.border },
          ]}
        >
          <View style={[styles.rowCenterGap, { flex: 1 }]}>
            <Pressable
              onPress={() => setActiveCitation(null)}
              accessibilityLabel="Retour à la réponse"
              style={[
                styles.roundBtn,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <ArrowLeft size={20} color={theme.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={[styles.titleMd, { color: theme.text }]}>
                Source citée
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.metaSmall, { color: theme.textMuted }]}
              >
                {activeCitation.docName} · p.{activeCitation.pageNumber}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.relevanceBadge,
              { backgroundColor: theme.emeraldBg },
            ]}
          >
            <Text style={[styles.boldSmall, { color: theme.emeraldText }]}>
              Pertinence {activeCitation.score.toFixed(2).replace('.', ',')}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border, gap: 14 },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.boldSmall, { color: theme.brandAccentText }]}>
              {activeCitation.chapterLabel}
            </Text>
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              Page {activeCitation.pageNumber} / {activeCitation.totalPages}
            </Text>
          </View>

          <Text style={[styles.bodyText, { color: theme.textMuted }]}>
            {activeCitation.contextBefore}
          </Text>

          <View
            style={[
              styles.excerptBox,
              {
                backgroundColor: theme.citationHighlightBg,
                borderColor: theme.brandViolet,
              },
            ]}
          >
            <Text
              style={[
                styles.excerptText,
                { color: theme.citationHighlightText },
              ]}
            >
              « {activeCitation.excerpt} »
            </Text>
          </View>

          <Text style={[styles.bodyText, { color: theme.textMuted }]}>
            {activeCitation.contextAfter}
          </Text>
        </View>

        <View style={styles.rowCenterGap}>
          <Pressable
            onPress={() => setActiveCitation(null)}
            style={[
              styles.secondaryFlexBtn,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.boldMid, { color: theme.text }]}>
              Retour à la réponse
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const cid = activeCitation.courseId;
              setActiveCitation(null);
              onOpenCourse(cid);
            }}
            style={[
              styles.primaryFlexBtn,
              { backgroundColor: theme.brandViolet },
            ]}
          >
            <Text style={[styles.boldMid, { color: '#FFFFFF' }]}>
              Ouvrir le cours
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={{ gap: 10 }}>
        <View>
          <Text style={[styles.titleLg, { color: theme.text }]}>
            Assistant IA
          </Text>
          <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
            Réponses strictement sourcées depuis vos documents indexés
          </Text>
        </View>

        <View style={styles.rowCenterGap}>
          <Pressable
            onPress={() => setCourseModalOpen(true)}
            style={[
              styles.filterSelectBtn,
              {
                flex: 1,
                backgroundColor: theme.card,
                borderColor: theme.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[styles.boldSmall, { color: theme.text, flex: 1 }]}
            >
              {selectedCourseObj
                ? `${selectedCourseObj.subjectName} · ${selectedCourseObj.title}`
                : 'Tous les cours'}
            </Text>
            <ChevronDown size={15} color={theme.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setShowHistory((v) => !v)}
            style={[
              styles.filterSelectBtn,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <History size={16} color={theme.text} />
            <Text style={[styles.boldSmall, { color: theme.text }]}>
              Historique
            </Text>
          </Pressable>
        </View>
      </View>

      {/* History Drawer */}
      {showHistory && (
        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border, gap: 10 },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.boldMid, { color: theme.text }]}>
              Historique des questions
            </Text>
            <Pressable onPress={() => setShowHistory(false)} hitSlop={8}>
              <X size={18} color={theme.textMuted} />
            </Pressable>
          </View>
          <View
            style={[
              styles.searchRow,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Search size={15} color={theme.textMuted} />
            <TextInput
              value={historySearch}
              onChangeText={setHistorySearch}
              placeholder="Rechercher une question…"
              placeholderTextColor={theme.textMuted}
              style={[styles.historyInput, { color: theme.text }]}
            />
          </View>
          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
            <View style={{ gap: 8 }}>
              {filteredHistory.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.historyItem,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.boldSmall,
                        { color: theme.text, flex: 1 },
                      ]}
                    >
                      {item.question}
                    </Text>
                    <View
                      style={[
                        styles.countPill,
                        {
                          backgroundColor:
                            item.outOfScope || item.citations.length === 0
                              ? theme.amberBg
                              : theme.brandTintBg,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '700',
                          color:
                            item.outOfScope || item.citations.length === 0
                              ? theme.amberText
                              : theme.brandAccentText,
                        }}
                      >
                        {item.citations.length} source(s)
                      </Text>
                    </View>
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.metaSmall,
                      {
                        color: item.outOfScope
                          ? theme.amberText
                          : theme.textMuted,
                      },
                    ]}
                  >
                    {item.answer}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      {/* Composer */}
      <View
        style={[
          styles.composer,
          { backgroundColor: theme.card, borderColor: theme.border },
        ]}
      >
        <TextInput
          value={question}
          editable={!offline}
          onChangeText={setQuestion}
          onSubmitEditing={() => void handleAsk()}
          returnKeyType="send"
          placeholder={
            offline
              ? 'Assistant IA indisponible hors connexion'
              : 'Posez une question sur vos cours…'
          }
          placeholderTextColor={theme.textMuted}
          style={[styles.composerInput, { color: theme.text }]}
        />
        <Pressable
          disabled={offline}
          onPress={() => void toggleDictation()}
          accessibilityLabel="Dicter une question"
          style={[
            styles.iconActionBtn,
            {
              backgroundColor: dictating ? '#DC2626' : theme.elevated,
              opacity: offline ? 0.4 : 1,
            },
          ]}
        >
          {dictating ? (
            <Square size={16} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Mic size={16} color={theme.textSecondary} />
          )}
        </Pressable>
        <Pressable
          disabled={offline || asking || !question.trim()}
          onPress={() => void handleAsk()}
          accessibilityLabel="Envoyer"
          style={[
            styles.iconActionBtn,
            {
              backgroundColor: theme.brandViolet,
              opacity: offline || asking || !question.trim() ? 0.4 : 1,
            },
          ]}
        >
          {asking ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <ArrowUp size={18} color="#FFFFFF" />
          )}
        </Pressable>
      </View>

      {/* Quick Test Prompts */}
      {!offline && (
        <View style={styles.wrapRow}>
          {[
            'Quelle différence entre OSPF et RIP ?',
            'Comment fonctionne un port Trunk 802.1Q ?',
            "Quel est le prix d'un routeur Cisco ?",
          ].map((sample) => (
            <Pressable
              key={sample}
              onPress={() => setQuestion(sample)}
              style={[
                styles.sampleChip,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.sampleChipText, { color: theme.textSecondary }]}>
                {sample}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {error && (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: theme.redBg, borderColor: theme.redBorder },
          ]}
        >
          <Text style={[styles.metaSmall, { color: theme.redText }]}>
            {error}
          </Text>
        </View>
      )}

      {/* Conversation Thread */}
      <View style={{ gap: 16 }}>
        {safeSessions.length === 0 ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.card,
                borderColor: theme.border,
                paddingVertical: 28,
              },
            ]}
          >
            <Text
              style={[
                styles.bodyText,
                { color: theme.textMuted, textAlign: 'center' },
              ]}
            >
              Posez une première question pour obtenir une réponse sourcée avec
              citations cliquables.
            </Text>
          </View>
        ) : (
          safeSessions.map((item) => {
            const citations = Array.isArray(item.citations)
              ? item.citations
              : [];
            return (
              <View key={item.id} style={{ gap: 10 }}>
                {/* User Bubble */}
                <View style={styles.userBubbleRow}>
                  <View
                    style={[
                      styles.userBubble,
                      { backgroundColor: theme.brandViolet },
                    ]}
                  >
                    <Text style={styles.userBubbleText}>{item.question}</Text>
                  </View>
                </View>

                {/* AI Response or Amber Guardrail */}
                {item.outOfScope ? (
                  <View
                    style={[
                      styles.guardrailCard,
                      {
                        backgroundColor: theme.amberBg,
                        borderColor: theme.amberBorder,
                      },
                    ]}
                  >
                    <View style={styles.rowCenterGap}>
                      <AlertTriangle size={16} color="#F59E0B" />
                      <Text
                        style={[styles.boldMid, { color: theme.amberText }]}
                      >
                        Pas d&apos;information dans vos cours
                      </Text>
                    </View>
                    <Text style={[styles.bodyText, { color: theme.amberText }]}>
                      {item.answer}
                    </Text>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.card,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        gap: 10,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.rowCenterGap}>
                        <Sparkles size={15} color={theme.brandAccentText} />
                        <Text
                          style={[
                            styles.boldSmall,
                            { color: theme.brandAccentText },
                          ]}
                        >
                          Réponse sourcée
                        </Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.microMuted,
                          { color: theme.textMuted, maxWidth: '50%' },
                        ]}
                      >
                        {item.courseTitle}
                      </Text>
                    </View>

                    <Text style={[styles.bodyText, { color: theme.text }]}>
                      {item.answer}
                    </Text>

                    {citations.length > 0 && (
                      <View style={[styles.wrapRow, { paddingTop: 4 }]}>
                        {citations.map((cit) => (
                          <Pressable
                            key={cit.chunkId}
                            onPress={() => setActiveCitation(cit)}
                            style={[
                              styles.citationPill,
                              { backgroundColor: theme.citationPillBg },
                            ]}
                          >
                            <BookOpen
                              size={13}
                              color={theme.citationPillText}
                            />
                            <Text
                              style={[
                                styles.citationPillText,
                                { color: theme.citationPillText },
                              ]}
                            >
                              {cit.chapterLabel} • p.{cit.pageNumber}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </View>
            );
          })
        )}
      </View>

      {/* Course Filter Modal */}
      <Modal
        visible={courseModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCourseModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setCourseModalOpen(false)}
        >
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.titleMd, { color: theme.text, marginBottom: 8 }]}>
              Filtrer par cours
            </Text>
            <Pressable
              onPress={() => {
                setSelectedCourseId('');
                setCourseModalOpen(false);
              }}
              style={[
                styles.modalOption,
                {
                  backgroundColor: !selectedCourseId
                    ? theme.brandTintBg
                    : theme.card,
                  borderColor: !selectedCourseId
                    ? theme.brandViolet
                    : theme.border,
                },
              ]}
            >
              <Text style={[styles.boldMid, { color: theme.text }]}>
                Tous les cours
              </Text>
            </Pressable>
            {allCourses.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => {
                  setSelectedCourseId(c.id);
                  setCourseModalOpen(false);
                }}
                style={[
                  styles.modalOption,
                  {
                    backgroundColor:
                      c.id === selectedCourseId
                        ? theme.brandTintBg
                        : theme.card,
                    borderColor:
                      c.id === selectedCourseId
                        ? theme.brandViolet
                        : theme.border,
                  },
                ]}
              >
                <Text style={[styles.boldMid, { color: theme.text }]}>
                  {c.subjectName} · {c.title}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  titleLg: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  titleMd: { fontSize: 17, fontWeight: '700' },
  boldMid: { fontSize: 14, fontWeight: '600' },
  boldSmall: { fontSize: 12, fontWeight: '600' },
  metaSmall: { fontSize: 12, lineHeight: 17 },
  microMuted: { fontSize: 11 },
  bodyText: { fontSize: 14, lineHeight: 21 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowCenterGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterSelectBtn: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  searchRow: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyInput: { flex: 1, fontSize: 13 },
  historyItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  composer: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 8,
    fontSize: 14,
  },
  iconActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sampleChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  sampleChipText: {
    fontSize: 12,
  },
  errorBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  userBubbleRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  userBubble: {
    maxWidth: '85%',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userBubbleText: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20,
  },
  guardrailCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  citationPill: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  citationPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sourceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  relevanceBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  excerptBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  excerptText: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 21,
  },
  secondaryFlexBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryFlexBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalSheet: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  modalOption: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
});
