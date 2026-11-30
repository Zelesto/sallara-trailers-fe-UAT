import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api, clearToken, getStoredToken, saveToken } from './src/api';
import type { Driver, Trip, User } from './src/api';

type Message = { text: string; error?: boolean } | null;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [driver, setDriver] = useState<Driver | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [clockedIn, setClockedIn] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [selectedTrip, setSelectedTrip] = useState<number | null>(null);
  const [odometer, setOdometer] = useState('');
  const [incidentType, setIncidentType] = useState('BREAKDOWN');
  const [severity, setSeverity] = useState('MEDIUM');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);

  useEffect(() => {
    getStoredToken()
      .then(async (token) => {
        if (!token) return;
        const result = await api<User | { user: User }>('/auth/me');
        const currentUser = 'user' in result ? result.user : result;
        await connectDriver(currentUser);
        setUser(currentUser);
      })
      .catch((error: Error) => setMessage({ text: error.message, error: true }));
  }, []);

  async function connectDriver(currentUser: User) {
    const records = await api<Driver[]>('/drivers');
    const match = records.find(
      (record) =>
        Number(record.app_user_id ?? record.appUserId) === Number(currentUser.id),
    );
    if (!match) {
      throw new Error('No driver profile is linked to this account. Contact dispatch.');
    }
    setDriver(match);
    await refreshDriverData(match.id);
  }

  async function refreshDriverData(driverId: number) {
    const [result, active] = await Promise.all([
      api<Trip[] | { content?: Trip[]; items?: Trip[] }>(
        `/trips/driver/${driverId}?page=0&size=100`,
      ),
      api<unknown>(`/timesheet/driver/${driverId}/active`),
    ]);
    setTrips(Array.isArray(result) ? result : result.content ?? result.items ?? []);
    setClockedIn(Boolean(active));
  }

  async function runAction(action: () => Promise<void>, success?: string) {
    setLoading(true);
    setMessage(null);
    try {
      await action();
      if (success) setMessage({ text: success });
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : 'Something went wrong.',
        error: true,
      });
    } finally {
      setLoading(false);
    }
  }

  async function signIn() {
    await runAction(async () => {
      const result = await api<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
        authenticated: false,
      });
      if (!result.token || !result.user) {
        throw new Error('The server returned an invalid sign-in response.');
      }
      await saveToken(result.token);
      await connectDriver(result.user);
      setUser(result.user);
      setPassword('');
    });
  }

  async function signOut() {
    await clearToken();
    setUser(null);
    setDriver(null);
    setTrips([]);
    setClockedIn(false);
    setMessage(null);
  }

  async function punch() {
    if (!driver) return;
    await runAction(async () => {
      await api('/timesheet/punch', {
        method: 'POST',
        body: JSON.stringify({
          driver_id: driver.id,
          punch_type: clockedIn ? 'CLOCK_OUT' : 'CLOCK_IN',
        }),
      });
      await refreshDriverData(driver.id);
    }, clockedIn ? 'Clocked out.' : 'Clocked in.');
  }

  async function updateTrip(trip: Trip, action: 'start' | 'end') {
    const reading = Number(odometer);
    if (!Number.isFinite(reading) || reading <= 0) {
      setMessage({ text: 'Enter a valid odometer reading first.', error: true });
      return;
    }
    await runAction(async () => {
      await api(`/trips/${trip.id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(
          action === 'start'
            ? { actualStartOdometer: reading }
            : { actualEndOdometer: reading },
        ),
      });
      setOdometer('');
      await refreshDriverData(driver!.id);
    }, action === 'start' ? 'Trip started.' : 'Trip ended.');
  }

  async function reportIncident() {
    if (selectedTrip === null || !description.trim()) {
      setMessage({ text: 'Choose a trip and enter an incident description.', error: true });
      return;
    }
    await runAction(async () => {
      await api(`/trips/${selectedTrip}/incidents`, {
        method: 'POST',
        body: JSON.stringify({
          incidentType,
          severity,
          description: description.trim(),
        }),
      });
      setDescription('');
    }, 'Incident reported.');
  }

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access to capture proof of delivery.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.8,
    });
    if (!result.canceled) setPhoto(result.assets[0]);
  }

  async function uploadPod() {
    if (selectedTrip === null || !photo) {
      setMessage({ text: 'Choose a trip and capture a POD photo first.', error: true });
      return;
    }
    await runAction(async () => {
      const form = new FormData();
      form.append('tripId', String(selectedTrip));
      form.append('deliveryDate', new Date().toISOString().slice(0, 10));
      form.append('customerName', selectedTripRecord?.customerName ?? 'Delivery');
      form.append(
        'driverName',
        `${driver?.first_name ?? ''} ${driver?.last_name ?? ''}`.trim(),
      );
      form.append(
        'file',
        {
          uri: photo.uri,
          name: photo.fileName ?? `pod-${Date.now()}.jpg`,
          type: photo.mimeType ?? 'image/jpeg',
        } as unknown as Blob,
      );
      await api('/pods/scan', { method: 'POST', body: form });
      setPhoto(null);
    }, 'POD photo uploaded.');
  }

  const selectedTripRecord = trips.find((trip) => trip.id === selectedTrip);

  if (!user || !driver) {
    return (
      <View style={styles.loginPage}>
        <StatusBar style="light" />
        <Text style={styles.brand}>TRAILERS</Text>
        <Text style={styles.title}>Driver sign in</Text>
        <Text style={styles.subtitle}>Sign in with your existing driver account.</Text>
        <TextInput
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="Email"
          placeholderTextColor="#8b9bb1"
          style={styles.input}
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          placeholder="Password"
          placeholderTextColor="#8b9bb1"
          secureTextEntry
          style={styles.input}
          value={password}
          onChangeText={setPassword}
        />
        {message && <Text style={styles.errorText}>{message.text}</Text>}
        <Button label="Sign in" onPress={signIn} disabled={loading || !email || !password} />
        {loading && <ActivityIndicator color="#c6f36b" style={styles.spinner} />}
        <Text style={styles.footer}>Driver access only</Text>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>TRAILERS</Text>
            <Text style={styles.greeting}>
              Hi, {driver.first_name ?? user.email.split('@')[0]}
            </Text>
          </View>
          <Pressable onPress={signOut}>
            <Text style={styles.signOut}>Sign out</Text>
          </Pressable>
        </View>

        {message && (
          <Text style={message.error ? styles.errorBanner : styles.successBanner}>
            {message.text}
          </Text>
        )}

        <View style={styles.clockCard}>
          <Text style={styles.sectionTitle}>Your shift</Text>
          <Text style={styles.status}>{clockedIn ? 'CLOCKED IN' : 'CLOCKED OUT'}</Text>
          <Button
            label={clockedIn ? 'Clock out' : 'Clock in'}
            onPress={punch}
            disabled={loading}
          />
        </View>

        <Text style={styles.sectionTitle}>My trips</Text>
        {trips.length === 0 ? (
          <Text style={styles.muted}>No trips are currently assigned to you.</Text>
        ) : (
          trips.map((trip) => {
            const status = String(trip.status ?? '').toUpperCase();
            const canStart = ['ASSIGNED', 'PLANNED'].includes(status);
            const canEnd = status === 'IN_PROGRESS';
            return (
              <Pressable
                key={trip.id}
                onPress={() => setSelectedTrip(trip.id)}
                style={[styles.tripCard, selectedTrip === trip.id && styles.selectedTrip]}
              >
                <View style={styles.tripHeading}>
                  <Text style={styles.tripNumber}>
                    {trip.tripNumber ?? `Trip ${trip.id}`}
                  </Text>
                  <Text style={styles.badge}>{status.replace(/_/g, ' ')}</Text>
                </View>
                <Text style={styles.muted}>{trip.customerName ?? 'Assigned trip'}</Text>
                {selectedTrip === trip.id && (canStart || canEnd) && (
                  <View style={styles.tripActions}>
                    <TextInput
                      keyboardType="decimal-pad"
                      placeholder="Odometer reading"
                      placeholderTextColor="#8b9bb1"
                      style={styles.input}
                      value={odometer}
                      onChangeText={setOdometer}
                    />
                    <Button
                      label={canStart ? 'Start trip' : 'End trip'}
                      onPress={() => updateTrip(trip, canStart ? 'start' : 'end')}
                      disabled={loading}
                    />
                  </View>
                )}
              </Pressable>
            );
          })
        )}

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Report incident</Text>
          <Text style={styles.fieldLabel}>Incident type</Text>
          <ChoiceRow
            values={['BREAKDOWN', 'ACCIDENT', 'DELAY', 'OTHER']}
            value={incidentType}
            onChange={setIncidentType}
          />
          <Text style={styles.fieldLabel}>Severity</Text>
          <ChoiceRow
            values={['LOW', 'MEDIUM', 'HIGH']}
            value={severity}
            onChange={setSeverity}
          />
          <TextInput
            multiline
            placeholder="Describe what happened"
            placeholderTextColor="#8b9bb1"
            style={[styles.input, styles.descriptionInput]}
            value={description}
            onChangeText={setDescription}
          />
          <Button label="Submit incident" onPress={reportIncident} disabled={loading} />
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Proof of delivery</Text>
          <Text style={styles.muted}>
            Select the delivered trip above, then capture and upload a photo.
          </Text>
          {photo && <Image source={{ uri: photo.uri }} style={styles.preview} />}
          <View style={styles.podActions}>
            <Button
              label="Take photo"
              onPress={takePhoto}
              disabled={loading}
              secondary
              fill
            />
            <Button label="Upload POD" onPress={uploadPod} disabled={loading || !photo} fill />
          </View>
        </View>
        {loading && <ActivityIndicator color="#c6f36b" style={styles.spinner} />}
      </ScrollView>
    </View>
  );
}

function ChoiceRow({
  values,
  value,
  onChange,
}: {
  values: string[];
  value: string;
  onChange: (choice: string) => void;
}) {
  return (
    <View style={styles.choiceRow}>
      {values.map((choice) => (
        <Pressable
          key={choice}
          onPress={() => onChange(choice)}
          style={[styles.choice, value === choice && styles.choiceSelected]}
        >
          <Text style={[styles.choiceText, value === choice && styles.choiceTextSelected]}>
            {choice}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Button({
  label,
  onPress,
  disabled,
  secondary = false,
  fill = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  fill?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && styles.secondaryButton,
        fill && styles.buttonFill,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0b1524' },
  content: { padding: 22, paddingTop: 58, paddingBottom: 42, gap: 16 },
  loginPage: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#0b1524',
    padding: 26,
    gap: 14,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: '#c6f36b', fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  greeting: { color: '#f4f7fb', fontSize: 25, fontWeight: '700', marginTop: 6 },
  title: { color: '#f4f7fb', fontSize: 27, fontWeight: '700', marginTop: 20 },
  subtitle: { color: '#9eacbf', fontSize: 15, marginBottom: 10 },
  signOut: { color: '#c6f36b', fontWeight: '600' },
  sectionTitle: { color: '#f4f7fb', fontSize: 18, fontWeight: '700', marginBottom: 10 },
  clockCard: { backgroundColor: '#172439', borderRadius: 18, padding: 18, gap: 10 },
  status: { color: '#c6f36b', fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
  tripCard: { backgroundColor: '#172439', borderRadius: 16, padding: 16, gap: 8 },
  selectedTrip: { borderWidth: 1, borderColor: '#c6f36b' },
  tripHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tripNumber: { color: '#f4f7fb', fontSize: 16, fontWeight: '700' },
  badge: { color: '#c6f36b', fontSize: 11, fontWeight: '700' },
  muted: { color: '#9eacbf', fontSize: 13 },
  tripActions: { gap: 10, marginTop: 8 },
  formCard: { backgroundColor: '#172439', borderRadius: 18, padding: 18, gap: 12 },
  fieldLabel: { color: '#c2cede', fontSize: 13, fontWeight: '600' },
  input: {
    color: '#f4f7fb',
    backgroundColor: '#0f1b2c',
    borderColor: '#2a3a50',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  descriptionInput: { minHeight: 88, textAlignVertical: 'top' },
  button: {
    backgroundColor: '#c6f36b',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  buttonFill: { flex: 1 },
  buttonText: { color: '#17220d', fontSize: 15, fontWeight: '800' },
  secondaryButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#c6f36b' },
  secondaryButtonText: { color: '#c6f36b' },
  buttonDisabled: { opacity: 0.5 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderColor: '#36465a', borderWidth: 1, borderRadius: 10, padding: 9 },
  choiceSelected: { borderColor: '#c6f36b', backgroundColor: '#26371e' },
  choiceText: { color: '#b8c5d5', fontSize: 11, fontWeight: '700' },
  choiceTextSelected: { color: '#c6f36b' },
  podActions: { flexDirection: 'row', gap: 10 },
  preview: { width: '100%', height: 190, borderRadius: 12, marginTop: 4 },
  errorText: { color: '#ff9999', lineHeight: 20 },
  errorBanner: {
    color: '#ffc0ba',
    backgroundColor: '#3a2024',
    padding: 12,
    borderRadius: 10,
    overflow: 'hidden',
  },
  successBanner: {
    color: '#d8f6ae',
    backgroundColor: '#23351d',
    padding: 12,
    borderRadius: 10,
    overflow: 'hidden',
  },
  spinner: { marginVertical: 8 },
  footer: { color: '#738298', textAlign: 'center', marginTop: 12 },
});
