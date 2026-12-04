import { useState } from 'react';
import type { ComponentRef, RefObject } from 'react';
import {
  Alert,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { api, ApiError } from './api';
import {
  clearIssueDiagnostics,
  getIssueClientLogs,
  getIssueRequestIds,
} from './issueDiagnostics';

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const MAX_PREVIEW_LINES = 40;
const orange = '#FD7500';
const ink = '#242A31';
const muted = '#667085';

type Props = {
  visible: boolean;
  captureTarget: RefObject<ComponentRef<typeof View> | null>;
  page: string;
};

export default function IssueReportControl({ visible, captureTarget, page }: Props) {
  const [captureLoading, setCaptureLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [screenshotUri, setScreenshotUri] = useState('');
  const [screenshotBase64, setScreenshotBase64] = useState('');
  const [clientLogs, setClientLogs] = useState<string[]>([]);
  const [serverLogs, setServerLogs] = useState<string[]>([]);
  const [requestIds, setRequestIds] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function closeReport() {
    if (submitting) return;
    setOpen(false);
    if (screenshotUri) releaseCapture(screenshotUri);
    setScreenshotUri('');
    setScreenshotBase64('');
    setConsent(false);
  }

  async function openReport() {
    setError('');
    setSuccess('');
    setDescription('');
    setConsent(false);
    setCaptureLoading(true);
    try {
      if (!captureTarget.current) throw new Error('Could not capture the current screen.');
      const uri = await captureRef(captureTarget.current, {
        format: 'png',
        quality: 0.65,
        result: 'tmpfile',
      });
      if (screenshotUri) releaseCapture(screenshotUri);
      const file = await FileSystem.getInfoAsync(uri);
      if (file.exists && file.size !== undefined && file.size > MAX_SCREENSHOT_BYTES) {
        throw new Error('The screen capture is over 5 MB. Close large images and try again.');
      }
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const ids = getIssueRequestIds();
      const logs = getIssueClientLogs();
      setScreenshotUri(uri);
      setScreenshotBase64(base64);
      setRequestIds(ids);
      setClientLogs(logs);
      setServerLogs([]);
      setOpen(true);
      try {
        const response = await api<{ events: string[] }>('/issue-reports/diagnostics', {
          method: 'POST',
          body: JSON.stringify({ requestIds: ids }),
        });
        setServerLogs(response.events ?? []);
      } catch {
        setError('Correlated server diagnostics could not be previewed. Request IDs will still be included.');
      }
    } catch (captureError) {
      const message = captureError instanceof Error ? captureError.message : 'Could not capture this screen.';
      setError(message);
      Alert.alert('Could not log issue', message);
    } finally {
      setCaptureLoading(false);
    }
  }

  async function submitReport() {
    if (!description.trim() || !screenshotBase64 || !consent || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await api<{ ticketNumber: string }>('/issue-reports', {
        method: 'POST',
        body: JSON.stringify({
          description: description.trim(),
          source: 'mobile',
          page,
          userAgent: `Sallara Driver mobile app (${Platform.OS} ${Platform.Version})`,
          requestIds,
          clientLogs,
          screenshotBase64,
        }),
      });
      setSuccess(`Report sent. Ticket ${response.ticketNumber || 'created'}.`);
      if (screenshotUri) releaseCapture(screenshotUri);
      clearIssueDiagnostics();
      setDescription('');
      setScreenshotUri('');
      setScreenshotBase64('');
      setClientLogs([]);
      setServerLogs([]);
      setRequestIds([]);
      setConsent(false);
    } catch (submitError) {
      setError(submitError instanceof ApiError
        ? submitError.message
        : submitError instanceof Error ? submitError.message : 'Could not send issue report.');
    } finally {
      setSubmitting(false);
    }
  }

  const diagnosticPreview = [...clientLogs, ...serverLogs].slice(-MAX_PREVIEW_LINES).join('\n');

  return (
    <>
      {visible && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Log an issue"
          disabled={captureLoading}
          onPress={() => void openReport()}
          style={styles.bubble}
        >
          {captureLoading
            ? <ActivityIndicator color="#FFFFFF" />
            : <Ionicons name="bug-outline" size={25} color="#FFFFFF" />}
        </Pressable>
      )}
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={closeReport}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>Log an issue</Text>
              {!!error && <Text style={styles.warning}>{error}</Text>}
              {!!success && <Text style={styles.success}>{success}</Text>}
              <TextInput
                accessibilityLabel="What happened?"
                multiline
                maxLength={4000}
                placeholder="Describe what happened"
                placeholderTextColor={muted}
                style={styles.description}
                value={description}
                onChangeText={setDescription}
              />
              <Text style={styles.caption}>{description.length}/4000 characters</Text>
              {!!screenshotUri && (
                <>
                  <Text style={styles.heading}>Current screen preview</Text>
                  <Image source={{ uri: screenshotUri }} style={styles.preview} resizeMode="contain" />
                </>
              )}
              <Text style={styles.heading}>Redacted diagnostic preview</Text>
              <Text style={styles.caption}>
                Review the screenshot and diagnostics before sending them to IT.
              </Text>
              <ScrollView style={styles.logPreview} nestedScrollEnabled>
                <Text selectable style={styles.logText}>
                  {diagnosticPreview || 'No client logs or correlated server diagnostics were captured.'}
                </Text>
              </ScrollView>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consent }}
                onPress={() => setConsent((checked) => !checked)}
                style={styles.consentRow}
              >
                <Text style={styles.checkbox}>{consent ? '☑' : '□'}</Text>
                <Text style={styles.consentText}>
                  I reviewed this report and consent to sending the screenshot and diagnostics to IT.
                </Text>
              </Pressable>
            </ScrollView>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={closeReport}
                style={[styles.actionButton, styles.cancelButton]}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!description.trim() || !screenshotBase64 || !consent || submitting}
                onPress={() => void submitReport()}
                style={[
                  styles.actionButton,
                  styles.sendButton,
                  (!description.trim() || !screenshotBase64 || !consent || submitting) && styles.disabled,
                ]}
              >
                {submitting
                  ? <ActivityIndicator color="#FFFFFF" />
                  : <Text style={styles.sendText}>Send to IT</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    right: 20,
    bottom: 28,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: orange,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    zIndex: 100,
  },
  bubbleText: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    padding: 18,
  },
  modalCard: {
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
  },
  title: { color: ink, fontSize: 21, fontWeight: '800', marginBottom: 14 },
  heading: { color: ink, fontSize: 14, fontWeight: '800', marginTop: 16, marginBottom: 6 },
  description: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: '#E4E7EC',
    borderRadius: 10,
    padding: 12,
    textAlignVertical: 'top',
    color: ink,
  },
  caption: { color: muted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  preview: { width: '100%', height: 210, backgroundColor: '#F7F7F8', borderRadius: 8 },
  logPreview: { maxHeight: 130, backgroundColor: '#F5F5F5', padding: 10, marginTop: 8 },
  logText: { color: ink, fontSize: 10, lineHeight: 15 },
  consentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  checkbox: { color: orange, fontSize: 23 },
  consentText: { flex: 1, color: ink, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  actionButton: { minHeight: 46, minWidth: 100, borderRadius: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { borderWidth: 1, borderColor: '#D0D5DD' },
  cancelText: { color: ink, fontWeight: '700' },
  sendButton: { backgroundColor: orange },
  sendText: { color: '#FFFFFF', fontWeight: '800' },
  disabled: { opacity: 0.5 },
  warning: { color: '#B54708', backgroundColor: '#FFF4E5', padding: 10, borderRadius: 8, marginBottom: 12 },
  success: { color: '#17814B', backgroundColor: '#ECFDF3', padding: 10, borderRadius: 8, marginBottom: 12 },
});
