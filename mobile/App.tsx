import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  PermissionsAndroid,
  Platform,
  SafeAreaView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

const URL_STORAGE_KEY = 'memorix_web_url';
const ENV_URL = (process.env.EXPO_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');

const BG = '#0F172A';
const SURFACE = '#1E293B';
const BORDER = '#334155';
const VIOLET = '#6D28D9';
const LILAC = '#A78BFA';
const TEXT = '#F8FAFC';
const MUTED = '#94A3B8';

export default function App() {
  const webViewRef = useRef<WebView>(null);
  const [booting, setBooting] = useState(true);
  const [appUrl, setAppUrl] = useState<string>(ENV_URL);
  const [draftUrl, setDraftUrl] = useState<string>(ENV_URL);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        if (Platform.OS === 'android') {
          await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.CAMERA,
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ]);
        }
        if (ENV_URL) {
          setAppUrl(ENV_URL);
          setDraftUrl(ENV_URL);
        } else {
          const saved = await SecureStore.getItemAsync(URL_STORAGE_KEY);
          if (saved) {
            setAppUrl(saved);
            setDraftUrl(saved);
          } else {
            setSettingsOpen(true);
          }
        }
      } catch {
        if (!ENV_URL) setSettingsOpen(true);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  const applyUrl = async () => {
    const clean = draftUrl.trim().replace(/\/+$/, '');
    if (!clean) return;
    const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    setDraftUrl(normalized);
    setLoadError(null);
    setAppUrl(normalized);
    setSettingsOpen(false);
    try {
      await SecureStore.setItemAsync(URL_STORAGE_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  };

  if (booting) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={LILAC} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />

      {appUrl && !loadError ? (
        <View style={styles.webWrap}>
          <WebView
            ref={webViewRef}
            source={{ uri: appUrl }}
            style={styles.webview}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
            allowsBackForwardNavigationGestures
            startInLoadingState
            renderLoading={() => (
              <View style={[styles.loadingOverlay, styles.center]}>
                <ActivityIndicator size="large" color={LILAC} />
                <Text style={styles.muted}>Chargement de Memorix...</Text>
              </View>
            )}
            onNavigationStateChange={(nav) => setCanGoBack(nav.canGoBack)}
            onError={(e) => setLoadError(e.nativeEvent.description || 'Connexion impossible')}
            onHttpError={(e) => {
              if (e.nativeEvent.statusCode >= 500) {
                setLoadError(`Erreur HTTP ${e.nativeEvent.statusCode}`);
              }
            }}
          />

          <TouchableOpacity
            style={styles.urlFloatingBtn}
            onPress={() => setSettingsOpen(true)}
            accessibilityLabel="Configurer URL du serveur"
          >
            <Text style={styles.urlFloatingText}>URL</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[styles.center, styles.emptyBox]}>
          <Text style={styles.title}>Memorix WebView</Text>
          <Text style={styles.mutedCenter}>
            {loadError
              ? `Impossible d'ouvrir ${appUrl}\n(${loadError})`
              : "Entrez l'URL du serveur Memorix (tunnel HTTPS ou IP locale)."}
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => setSettingsOpen(true)}
          >
            <Text style={styles.primaryBtnText}>
              {loadError ? "Modifier l'URL ou réessayer" : "Configurer l'URL"}
            </Text>
          </TouchableOpacity>
          {loadError && (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => {
                setLoadError(null);
                webViewRef.current?.reload();
              }}
            >
              <Text style={styles.secondaryBtnText}>Réessayer</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (appUrl) setSettingsOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.backdrop}
        >
          <View style={styles.modalCard}>
            <Text style={styles.title}>URL de l'application Memorix</Text>
            <Text style={styles.muted}>
              Saisissez l'URL publique du serveur Express (port 3000) ou passez EXPO_PUBLIC_APP_URL au lancement.
            </Text>
            <TextInput
              style={styles.input}
              value={draftUrl}
              onChangeText={setDraftUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://votre-tunnel.trycloudflare.com"
              placeholderTextColor={MUTED}
            />
            <View style={styles.btnRow}>
              {appUrl ? (
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => setSettingsOpen(false)}
                >
                  <Text style={styles.secondaryBtnText}>Annuler</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1 }]}
                onPress={applyUrl}
              >
                <Text style={styles.primaryBtnText}>Ouvrir l'app</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
    paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight ?? 0 : 0,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webWrap: {
    flex: 1,
    backgroundColor: BG,
  },
  webview: {
    flex: 1,
    backgroundColor: BG,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: BG,
    gap: 12,
  },
  urlFloatingBtn: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: BORDER,
  },
  urlFloatingText: {
    color: LILAC,
    fontSize: 11,
    fontWeight: '700',
  },
  emptyBox: {
    padding: 24,
    gap: 14,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.82)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: SURFACE,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    gap: 12,
  },
  title: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '800',
  },
  muted: {
    color: MUTED,
    fontSize: 12.5,
    lineHeight: 18,
  },
  mutedCenter: {
    color: MUTED,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  input: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: TEXT,
    fontSize: 14,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    minHeight: 46,
    backgroundColor: VIOLET,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 46,
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '600',
  },
});
