import {
  Bell,
  ChevronRight,
  Globe,
  LogOut,
  Moon,
  Palette,
  Shield,
  Sun,
  Trash2,
  User,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api } from '../lib/api';
import {
  isSoundEnabled,
  playPop,
  playTap,
  setSoundEnabled,
} from '../lib/sound';
import type { AppTheme } from '../theme';
import type { Subject, ThemeMode, UserProfile } from '../types/memorix';

interface ProfileViewProps {
  user: UserProfile;
  subjects: Subject[];
  theme: AppTheme;
  offline?: boolean;
  offlineSimulated: boolean;
  onToggleOfflineSimulated: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onSubjectsRefresh: () => void;
  onSignOut: () => void;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const PALETTE = [
  '#38BDF8',
  '#F59E0B',
  '#F87171',
  '#4ADE80',
  '#A78BFA',
  '#EC4899',
];

export function ProfileView({
  user,
  subjects,
  theme,
  offline = false,
  offlineSimulated,
  onToggleOfflineSimulated,
  onUserUpdated,
  onSubjectsRefresh,
  onSignOut,
}: ProfileViewProps) {
  const [section, setSection] = useState<
    'main' | 'reminders' | 'subjects' | 'privacy'
  >('main');
  const [saving, setSaving] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [subjectToDelete, setSubjectToDelete] = useState<Subject | null>(null);
  const [deletingSubject, setDeletingSubject] = useState(false);
  const [subjectError, setSubjectError] = useState<string | null>(null);

  const handleToggleSound = (val: boolean) => {
    setSoundOn(val);
    setSoundEnabled(val);
    if (val) playPop();
  };

  const updatePrefs = async (patch: Partial<UserProfile>) => {
    setSaving(true);
    try {
      const res = await api.updatePreferences(patch);
      onUserUpdated(res.user);
    } catch {
      onUserUpdated({ ...user, ...patch });
    } finally {
      setSaving(false);
    }
  };

  if (section === 'reminders') {
    const toggleDay = (idx: number) => {
      const exists = user.reminders.days.includes(idx);
      const days = exists
        ? user.reminders.days.filter((d) => d !== idx)
        : [...user.reminders.days, idx].sort((a, b) => a - b);
      void updatePrefs({
        reminders: { ...user.reminders, days },
      });
    };

    return (
      <View style={styles.container}>
        <Pressable
          onPress={() => setSection('main')}
          style={[
            styles.backChip,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.boldSmall, { color: theme.text }]}>
            ← Profil
          </Text>
        </Pressable>

        <Text style={[styles.titleLg, { color: theme.text }]}>
          Rappels de révision
        </Text>

        <View
          style={[
            styles.card,
            styles.rowBetween,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.boldMid, { color: theme.text }]}>
              Rappel quotidien
            </Text>
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              Objectif discret, sans série ni pression
            </Text>
          </View>
          <Switch
            value={user.reminders.enabled}
            onValueChange={(val) =>
              void updatePrefs({
                reminders: { ...user.reminders, enabled: val },
              })
            }
            trackColor={{ false: theme.elevated, true: theme.brandViolet }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View
          style={[
            styles.card,
            styles.rowBetween,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.boldMid, { color: theme.text }]}>Heure</Text>
          <TextInput
            value={user.reminders.time}
            onChangeText={(val) =>
              void updatePrefs({
                reminders: { ...user.reminders, time: val },
              })
            }
            placeholder="19:00"
            placeholderTextColor="rgba(255,255,255,0.65)"
            maxLength={5}
            style={[
              styles.timeInput,
              { backgroundColor: theme.brandViolet },
            ]}
          />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={[styles.boldSmall, { color: theme.textMuted }]}>
            Jours
          </Text>
          <View style={styles.daysRow}>
            {WEEKDAYS.map((day, idx) => {
              const active = user.reminders.days.includes(idx);
              return (
                <Pressable
                  key={idx}
                  onPress={() => toggleDay(idx)}
                  style={[
                    styles.dayCircle,
                    {
                      backgroundColor: active
                        ? theme.brandViolet
                        : theme.card,
                      borderColor: active ? theme.brandViolet : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      { color: active ? '#FFFFFF' : theme.textMuted },
                    ]}
                  >
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.isDark
                ? 'rgba(46, 16, 101, 0.4)'
                : '#F5F3FF',
              borderColor: theme.brandViolet,
              gap: 6,
            },
          ]}
        >
          <Text
            style={[styles.microLabel, { color: theme.brandAccentText }]}
          >
            Prochaine révision
          </Text>
          <Text style={[styles.titleMd, { color: theme.text }]}>
            Aujourd&apos;hui à {user.reminders.time}
          </Text>
          <Text style={[styles.metaSmall, { color: theme.textSecondary }]}>
            Quiz ciblé de 5 questions sur vos notions faibles
          </Text>
          <View
            style={[
              styles.durationBadge,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255,255,255,0.1)'
                  : 'rgba(15,23,42,0.08)',
              },
            ]}
          >
            <Text style={[styles.metaSmall, { color: theme.text }]}>
              ≈ 5 minutes
            </Text>
          </View>
        </View>
      </View>
    );
  }

  if (section === 'subjects') {
    return (
      <View style={styles.container}>
        <Pressable
          onPress={() => setSection('main')}
          style={[
            styles.backChip,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.boldSmall, { color: theme.text }]}>
            ← Profil
          </Text>
        </Pressable>

        <Text style={[styles.titleLg, { color: theme.text }]}>
          Matières &amp; couleurs
        </Text>

        <View style={{ gap: 10 }}>
          {subjects.map((subj) => (
            <View
              key={subj.id}
              style={[
                styles.card,
                styles.rowBetween,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View style={[styles.rowCenterGap, { flex: 1 }]}>
                <View
                  style={[
                    styles.colorDot,
                    { backgroundColor: subj.colorHex },
                  ]}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.boldMid, { color: theme.text, flex: 1 }]}
                >
                  {subj.name}
                </Text>
              </View>
              <View style={styles.paletteRow}>
                {PALETTE.map((hex) => {
                  const selected = subj.colorHex === hex;
                  return (
                    <Pressable
                      key={hex}
                      onPress={() =>
                        void api
                          .updateSubject(subj.id, { colorHex: hex })
                          .then(() => onSubjectsRefresh())
                      }
                      style={[
                        styles.swatch,
                        {
                          backgroundColor: hex,
                          borderColor: selected ? '#FFFFFF' : 'transparent',
                          borderWidth: selected ? 2 : 0,
                        },
                      ]}
                    />
                  );
                })}
                {!offline && (
                  <Pressable
                    onPress={() => {
                      playTap();
                      setSubjectError(null);
                      setSubjectToDelete(subj);
                    }}
                    accessibilityLabel={`Supprimer ${subj.name}`}
                    style={[
                      styles.subjectTrashBtn,
                      {
                        backgroundColor: theme.redBg,
                        borderColor: theme.redBorder,
                      },
                    ]}
                  >
                    <Trash2 size={14} color={theme.redText} />
                  </Pressable>
                )}
              </View>
            </View>
          ))}
        </View>

        <Modal
          visible={Boolean(subjectToDelete)}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!deletingSubject) setSubjectToDelete(null);
          }}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!deletingSubject) setSubjectToDelete(null);
            }}
          >
            <Pressable
              onPress={() => {}}
              style={[
                styles.modalCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.titleMd, { color: theme.text }]}>
                Supprimer cette matière ?
              </Text>
              <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                « {subjectToDelete?.name} » et tous ses cours, documents, fiches
                et quiz seront définitivement supprimés.
              </Text>
              {subjectError && (
                <Text style={[styles.metaSmall, { color: theme.redText }]}>
                  {subjectError}
                </Text>
              )}
              <View style={styles.modalActions}>
                <Pressable
                  disabled={deletingSubject}
                  onPress={() => setSubjectToDelete(null)}
                  style={[
                    styles.modalCancelBtn,
                    { backgroundColor: theme.card, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.boldSmall, { color: theme.text }]}>
                    Annuler
                  </Text>
                </Pressable>
                <Pressable
                  disabled={deletingSubject}
                  onPress={async () => {
                    if (!subjectToDelete) return;
                    setDeletingSubject(true);
                    setSubjectError(null);
                    try {
                      await api.deleteSubject(subjectToDelete.id);
                      setSubjectToDelete(null);
                      onSubjectsRefresh();
                    } catch (err) {
                      setSubjectError(
                        (err as Error).message ||
                          'Impossible de supprimer la matière.'
                      );
                    } finally {
                      setDeletingSubject(false);
                    }
                  }}
                  style={[
                    styles.modalDeleteBtn,
                    { opacity: deletingSubject ? 0.65 : 1 },
                  ]}
                >
                  {deletingSubject ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Trash2 size={14} color="#FFFFFF" />
                  )}
                  <Text style={styles.modalDeleteText}>
                    {deletingSubject ? 'Suppression…' : 'Supprimer'}
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  }

  if (section === 'privacy') {
    return (
      <View style={styles.container}>
        <Pressable
          onPress={() => setSection('main')}
          style={[
            styles.backChip,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.boldSmall, { color: theme.text }]}>
            ← Profil
          </Text>
        </Pressable>

        <Text style={[styles.titleLg, { color: theme.text }]}>
          Confidentialité &amp; données
        </Text>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border, gap: 12 },
          ]}
        >
          <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
            Vos documents PDF, captures OCR et notes vocales sont isolés par
            identifiant étudiant (userId) dans l&apos;index vectoriel Qdrant et
            ne sont jamais partagés avec d&apos;autres comptes.
          </Text>
          <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
            L&apos;assistant IA répond uniquement à partir de vos propres
            passages indexés et vérifie chaque citation avant affichage.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Profile Hero Card */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.card, borderColor: theme.border },
        ]}
      >
        <View
          style={[
            styles.avatarCircle,
            { backgroundColor: theme.brandViolet },
          ]}
        >
          <User size={36} color="#FFFFFF" />
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={[styles.titleMd, { color: theme.text }]}>
            {user.fullName}
          </Text>
          <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
            {user.email} · {user.studyLevel}
          </Text>
        </View>

        <View style={styles.statsRow}>
          <View
            style={[
              styles.statBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.statVal, { color: theme.text }]}>
              {user.coursesCount}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>
              cours
            </Text>
          </View>
          <View
            style={[
              styles.statBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.statVal, { color: theme.text }]}>
              {user.quizzesCount}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>
              quiz
            </Text>
          </View>
          <View
            style={[
              styles.statBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.statVal, { color: theme.brandAccentText }]}>
              {user.globalMastery}%
            </Text>
            <Text style={[styles.statLabel, { color: theme.textMuted }]}>
              maîtrise
            </Text>
          </View>
        </View>
      </View>

      {/* Settings List */}
      <View
        style={[
          styles.listCard,
          { backgroundColor: theme.card, borderColor: theme.border },
        ]}
      >
        <Pressable
          onPress={() => {
            playTap();
            setSection('subjects');
          }}
          style={[styles.listRow, { borderBottomColor: theme.border }]}
        >
          <View style={styles.rowCenterGap}>
            <Palette size={17} color={theme.brandLilac} />
            <Text style={[styles.rowLabel, { color: theme.text }]}>
              Matières &amp; couleurs
            </Text>
          </View>
          <ChevronRight size={17} color={theme.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            playTap();
            setSection('reminders');
          }}
          style={[styles.listRow, { borderBottomColor: theme.border }]}
        >
          <View style={styles.rowCenterGap}>
            <Bell size={17} color={theme.brandLilac} />
            <Text style={[styles.rowLabel, { color: theme.text }]}>
              Rappels de révision
            </Text>
          </View>
          <View style={styles.rowCenterGap}>
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              {user.reminders.enabled ? user.reminders.time : 'Désactivé'}
            </Text>
            <ChevronRight size={17} color={theme.textMuted} />
          </View>
        </Pressable>

        <View style={[styles.listRow, { borderBottomColor: theme.border }]}>
          <View style={styles.rowCenterGap}>
            <Globe size={17} color={theme.brandLilac} />
            <Text style={[styles.rowLabel, { color: theme.text }]}>Langue</Text>
          </View>
          <View
            style={[styles.miniSegment, { backgroundColor: theme.elevated }]}
          >
            {(['fr', 'en'] as const).map((lang) => {
              const active = user.language === lang;
              return (
                <Pressable
                  key={lang}
                  disabled={saving}
                  onPress={() => void updatePrefs({ language: lang })}
                  style={[
                    styles.miniSegmentBtn,
                    active && { backgroundColor: theme.brandViolet },
                  ]}
                >
                  <Text
                    style={[
                      styles.miniSegmentText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {lang === 'fr' ? 'FR' : 'EN'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.listRow, { borderBottomColor: theme.border }]}>
          <View style={styles.rowCenterGap}>
            {user.themePreference === 'light' ? (
              <Sun size={17} color="#F59E0B" />
            ) : (
              <Moon size={17} color={theme.brandLilac} />
            )}
            <Text style={[styles.rowLabel, { color: theme.text }]}>
              Apparence
            </Text>
          </View>
          <View
            style={[styles.miniSegment, { backgroundColor: theme.elevated }]}
          >
            {(['dark', 'light', 'auto'] as ThemeMode[]).map((m) => {
              const active = user.themePreference === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => void updatePrefs({ themePreference: m })}
                  style={[
                    styles.miniSegmentBtn,
                    active && { backgroundColor: theme.brandViolet },
                  ]}
                >
                  <Text
                    style={[
                      styles.miniSegmentText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {m === 'dark' ? 'Sombre' : m === 'light' ? 'Clair' : 'Auto'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.listRow, { borderBottomColor: theme.border }]}>
          <View style={[styles.rowCenterGap, { flex: 1 }]}>
            {soundOn ? (
              <Volume2 size={17} color="#10B981" />
            ) : (
              <VolumeX size={17} color={theme.textMuted} />
            )}
            <Text style={[styles.rowLabel, { color: theme.text }]}>
              Effets sonores
            </Text>
          </View>
          <Switch
            value={soundOn}
            onValueChange={handleToggleSound}
            trackColor={{ false: theme.elevated, true: '#10B981' }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={[styles.listRow, { borderBottomColor: theme.border }]}>
          <View style={[styles.rowCenterGap, { flex: 1 }]}>
            <WifiOff size={17} color="#F59E0B" />
            <Text style={[styles.rowLabel, { color: theme.text }]}>
              Mode hors connexion (test cache)
            </Text>
          </View>
          <Switch
            value={offlineSimulated}
            onValueChange={onToggleOfflineSimulated}
            trackColor={{ false: theme.elevated, true: '#F59E0B' }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Pressable
          onPress={() => setSection('privacy')}
          style={[styles.listRow, { borderBottomWidth: 0 }]}
        >
          <View style={styles.rowCenterGap}>
            <Shield size={17} color={theme.brandLilac} />
            <Text style={[styles.rowLabel, { color: theme.text }]}>
              Confidentialité &amp; données
            </Text>
          </View>
          <ChevronRight size={17} color={theme.textMuted} />
        </Pressable>
      </View>

      {/* Sign Out */}
      <Pressable
        onPress={onSignOut}
        style={[
          styles.signOutBtn,
          { backgroundColor: theme.redBg, borderColor: theme.redBorder },
        ]}
      >
        <LogOut size={16} color={theme.redText} />
        <Text style={[styles.boldMid, { color: theme.redText }]}>
          Se déconnecter
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 18 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 14,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    paddingTop: 6,
  },
  statBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
  },
  statVal: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 11, marginTop: 2 },
  listCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  listRow: {
    minHeight: 56,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowLabel: { fontSize: 14, fontWeight: '500' },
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
  miniSegment: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    gap: 2,
  },
  miniSegmentBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  miniSegmentText: {
    fontSize: 11,
    fontWeight: '600',
  },
  signOutBtn: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  backChip: {
    alignSelf: 'flex-start',
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
  },
  titleLg: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  titleMd: { fontSize: 18, fontWeight: '700' },
  boldMid: { fontSize: 14, fontWeight: '600' },
  boldSmall: { fontSize: 12, fontWeight: '600' },
  metaSmall: { fontSize: 12, lineHeight: 17 },
  microLabel: { fontSize: 11, fontWeight: '600' },
  bodyText: { fontSize: 14, lineHeight: 21 },
  timeInput: {
    minHeight: 40,
    minWidth: 74,
    paddingHorizontal: 12,
    borderRadius: 12,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dayCircle: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: { fontSize: 12, fontWeight: '700' },
  durationBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginTop: 4,
  },
  colorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  paletteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  subjectTrashBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDeleteBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalDeleteText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
