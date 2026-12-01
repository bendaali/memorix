import {
  AlertTriangle,
  Clock,
  FileText,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { playTap } from '../lib/sound';
import type { AppTheme } from '../theme';
import type {
  DocumentContentPayload,
  DocumentRecord,
} from '../types/memorix';

interface DocumentReaderModalProps {
  document: DocumentRecord | null;
  theme: AppTheme;
  offline: boolean;
  onClose: () => void;
  onDeleteRequest?: (doc: DocumentRecord) => void;
}

export function DocumentReaderModal({
  document,
  theme,
  offline,
  onClose,
  onDeleteRequest,
}: DocumentReaderModalProps) {
  const [content, setContent] = useState<DocumentContentPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadContent = useCallback(async (docId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.documentContent(docId);
      setContent(res);
    } catch (err) {
      setError(
        (err as Error).message || 'Impossible de charger le contenu du document.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!document) {
      setContent(null);
      setError(null);
      return;
    }
    if (offline) {
      setContent(null);
      setError(
        'La lecture du texte complet nécessite une connexion au serveur Memorix.'
      );
      return;
    }
    void loadContent(document.id);
  }, [document?.id, offline, loadContent]);

  const docTypeLabel =
    document?.docType === 'IMAGE_OCR'
      ? 'Scan OCR'
      : document?.docType === 'AUDIO_STT'
        ? 'Transcription audio'
        : 'Document texte / PDF';

  return (
    <Modal
      visible={Boolean(document)}
      animationType="slide"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.safeRoot, { backgroundColor: theme.canvas }]}
      >
        {/* Header */}
        <View
          style={[
            styles.header,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.brandTintBg },
              ]}
            >
              <FileText size={18} color={theme.brandAccentText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                numberOfLines={1}
                style={[styles.headerTitle, { color: theme.text }]}
              >
                {document?.filename || 'Document'}
              </Text>
              <Text style={[styles.headerSub, { color: theme.textMuted }]}>
                {docTypeLabel} · {document?.pageCount ?? 1} page(s) ·{' '}
                {document?.chunkCount ?? 0} passage(s)
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            {document && onDeleteRequest && !offline && (
              <Pressable
                onPress={() => {
                  playTap();
                  onDeleteRequest(document);
                }}
                accessibilityLabel="Supprimer le document"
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
                onClose();
              }}
              accessibilityLabel="Fermer le lecteur"
              style={[
                styles.iconBtn,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <X size={18} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {/* Body */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollBody}
        >
          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={theme.brandAccentText} />
              <Text style={[styles.stateText, { color: theme.textMuted }]}>
                Chargement du texte du document…
              </Text>
            </View>
          ) : error ? (
            <View
              style={[
                styles.noticeCard,
                { backgroundColor: theme.redBg, borderColor: theme.redBorder },
              ]}
            >
              <AlertTriangle size={20} color={theme.redText} />
              <Text style={[styles.noticeText, { color: theme.redText }]}>
                {error}
              </Text>
              {document && !offline && (
                <Pressable
                  onPress={() => void loadContent(document.id)}
                  style={[
                    styles.retryBtn,
                    { backgroundColor: theme.brandViolet },
                  ]}
                >
                  <RefreshCw size={14} color="#FFFFFF" />
                  <Text style={styles.retryBtnText}>Réessayer</Text>
                </Pressable>
              )}
            </View>
          ) : document?.indexingStatus === 'EN_COURS' ||
            document?.indexingStatus === 'EN_ATTENTE' ? (
            <View
              style={[
                styles.noticeCard,
                {
                  backgroundColor: theme.amberBg,
                  borderColor: theme.amberBorder,
                },
              ]}
            >
              <Clock size={20} color={theme.amberText} />
              <Text style={[styles.noticeText, { color: theme.amberText }]}>
                Ce document est encore en cours d&apos;extraction et
                d&apos;indexation. Patientez quelques secondes puis actualisez.
              </Text>
              <Pressable
                onPress={() => void loadContent(document.id)}
                style={[
                  styles.retryBtn,
                  { backgroundColor: theme.brandViolet },
                ]}
              >
                <RefreshCw size={14} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Actualiser</Text>
              </Pressable>
            </View>
          ) : document?.indexingStatus === 'ERREUR' ? (
            <View
              style={[
                styles.noticeCard,
                { backgroundColor: theme.redBg, borderColor: theme.redBorder },
              ]}
            >
              <AlertTriangle size={20} color={theme.redText} />
              <Text style={[styles.noticeText, { color: theme.redText }]}>
                {document.errorMessage ||
                  "Une erreur est survenue lors de l'extraction de ce document."}
              </Text>
            </View>
          ) : content && content.pages.length > 0 ? (
            <View style={{ gap: 14 }}>
              {content.pages.map((page) => (
                <View
                  key={page.pageNumber}
                  style={[
                    styles.pageCard,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.pageHeader,
                      { borderBottomColor: theme.border },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pageBadge,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      Page {page.pageNumber}
                    </Text>
                  </View>
                  <Text
                    selectable
                    style={[styles.pageText, { color: theme.text }]}
                  >
                    {page.text}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <View
              style={[
                styles.noticeCard,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <FileText size={20} color={theme.textMuted} />
              <Text style={[styles.noticeText, { color: theme.textMuted }]}>
                Aucun texte extrait n&apos;est disponible pour ce document.
              </Text>
            </View>
          )}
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
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 11,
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
    paddingBottom: 36,
  },
  centerState: {
    minHeight: 260,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  stateText: {
    fontSize: 13,
  },
  noticeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 12,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  pageCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  pageHeader: {
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  pageBadge: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  pageText: {
    fontSize: 14,
    lineHeight: 22,
  },
});
