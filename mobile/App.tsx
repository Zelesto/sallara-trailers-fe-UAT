import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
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
import * as FileSystem from 'expo-file-system/legacy';
import { api, ApiError, clearToken, createActionId, getStoredToken, saveToken } from './src/api';
import {
  clearLocalData,
  completeQueuedAction,
  enqueueAction,
  getQueuedActions,
  readCache,
  recordQueuedActionFailure,
  retryQueuedAction,
  saveCache,
} from './src/offline';
import type {
  Driver,
  FuelSlip,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  MoneyRequest,
  TimesheetEntry,
  TripUpdate,
  Trip,
  User,
} from './src/api';

type Message = { text: string; error?: boolean } | null;
type Page<T> = { content: T[]; totalPages: number };
type CachedSession = { user: User; driver: Driver };
type CachedDriverData = {
  trips: Trip[];
  clockedIn: boolean;
  timesheets: TimesheetEntry[];
  leaveTypes: LeaveType[];
  leaveRequests: LeaveRequest[];
  leaveBalances: LeaveBalance[];
  fuelSlips: FuelSlip[];
  moneyRequests: MoneyRequest[];
};

function formatLocalDateTime(date: Date) {
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  return `${day}T${time}`;
}

function formatLocalDate(date: Date) {
  return formatLocalDateTime(date).slice(0, 10);
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [driver, setDriver] = useState<Driver | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetEntry[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<LeaveBalance[]>([]);
  const [fuelSlips, setFuelSlips] = useState<FuelSlip[]>([]);
  const [moneyRequests, setMoneyRequests] = useState<MoneyRequest[]>([]);
  const [tripUpdates, setTripUpdates] = useState<TripUpdate[]>([]);
  const [clockedIn, setClockedIn] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [queuedActions, setQueuedActions] = useState<Awaited<ReturnType<typeof getQueuedActions>>>([]);
  const [message, setMessage] = useState<Message>(null);
  const [selectedTrip, setSelectedTrip] = useState<number | null>(null);
  const [odometer, setOdometer] = useState('');
  const [incidentType, setIncidentType] = useState('BREAKDOWN');
  const [severity, setSeverity] = useState('MEDIUM');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState<number | null>(null);
  const [leaveStartDate, setLeaveStartDate] = useState('');
  const [leaveEndDate, setLeaveEndDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [fuelQuantity, setFuelQuantity] = useState('');
  const [fuelUnitPrice, setFuelUnitPrice] = useState('');
  const [fuelOdometer, setFuelOdometer] = useState('');
  const [fuelStation, setFuelStation] = useState('');
  const [fuelReceipt, setFuelReceipt] = useState('');
  const [progressType, setProgressType] = useState('ARRIVAL');
  const [progressLocation, setProgressLocation] = useState('');
  const [progressNotes, setProgressNotes] = useState('');
  const [moneyRequestType, setMoneyRequestType] = useState('FOOD');
  const [moneyAmount, setMoneyAmount] = useState('');
  const [moneyReason, setMoneyReason] = useState('');
  const syncing = useRef(false);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const [cachedSession, cachedData, token] = await Promise.all([
          readCache<CachedSession>('driver-session'),
          readCache<CachedDriverData>('driver-data'),
          getStoredToken(),
        ]);
        if (!token) {
          await clearLocalData();
          return;
        }
        if (cachedSession && active) {
          setUser(cachedSession.user);
          setDriver(cachedSession.driver);
          if (cachedData) applyDriverData(cachedData);
          setOffline(true);
        }
        await refreshQueueState();
        const result = await api<User | { user: User }>('/auth/me');
        const currentUser = 'user' in result ? result.user : result;
        const currentDriver = await connectDriver();
        await saveCache('driver-session', { user: currentUser, driver: currentDriver });
        if (active) {
          setUser(currentUser);
          setOffline(false);
          const result = await syncPendingActions();
          if (result !== 'REVOKED') await refreshDriverData();
        }
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          await revokeLocalAccess();
          return;
        }
        if (active) {
          setOffline(true);
          setMessage({
            text: error instanceof Error
              ? `Offline mode. ${error.message}`
              : 'Offline mode. Showing the last saved trip data.',
          });
        }
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && user) void reconnectAndSync();
    });
    return () => subscription.remove();
  }, [user]);

  async function connectDriver() {
    const profile = await api<Driver>('/driver/mobile/me');
    setDriver(profile);
    await refreshDriverData();
    return profile;
  }

  async function refreshDriverData() {
    const today = new Date();
    const startDate = new Date(today);
    startDate.setMonth(startDate.getMonth() - 3);
    const dateParam = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    try {
      const [allTrips, active, timesheetData, types, requests, balances, slips, money] = await Promise.all([
        fetchAllTrips(),
        api<unknown>('/driver/mobile/timesheets/active'),
        api<TimesheetEntry[]>(
          `/driver/mobile/timesheets?startDate=${dateParam(startDate)}&endDate=${dateParam(today)}`,
        ),
        api<LeaveType[]>('/driver/mobile/leave/types'),
        api<LeaveRequest[]>('/driver/mobile/leave/requests'),
        api<LeaveBalance[]>('/driver/mobile/leave/balances'),
        api<FuelSlip[]>('/driver/mobile/fuel-slips'),
        api<MoneyRequest[]>('/driver/mobile/money-requests'),
      ]);
      const data: CachedDriverData = {
        trips: allTrips,
        clockedIn: Boolean(active),
        timesheets: timesheetData,
        leaveTypes: types,
        leaveRequests: requests,
        leaveBalances: balances,
        fuelSlips: slips,
        moneyRequests: money,
      };
      applyDriverData(data);
      await saveCache('driver-data', data);
      setOffline(false);
    } catch (error) {
      if (error instanceof ApiError
        && (error.status === 401 || error.status === 403
          || (error.status < 500 && error.status !== 408 && error.status !== 429))) {
        throw error;
      }
      const cachedData = await readCache<CachedDriverData>('driver-data');
      if (!cachedData) throw error;
      applyDriverData(cachedData);
      setOffline(true);
    }
  }

  function applyDriverData(data: CachedDriverData) {
    setTrips(data.trips);
    setClockedIn(data.clockedIn);
    setTimesheets(data.timesheets);
    setLeaveTypes(data.leaveTypes);
    setLeaveTypeId((current) => current ?? data.leaveTypes[0]?.id ?? null);
    setLeaveRequests(data.leaveRequests);
    setLeaveBalances(data.leaveBalances);
    setFuelSlips(data.fuelSlips);
    setMoneyRequests(data.moneyRequests);
  }

  async function refreshQueueState() {
    const actions = await getQueuedActions();
    setQueuedActions(actions);
    setQueuedCount(actions.length);
  }

  function hasQueuedAction(path: string) {
    return queuedActions.some((action) => action.path === path);
  }

  async function revokeLocalAccess() {
    const fileCleanupFailed = await clearQueuedFiles();
    await clearToken();
    await clearLocalData();
    setUser(null);
    setDriver(null);
    setTrips([]);
    setTimesheets([]);
    setLeaveTypes([]);
    setLeaveRequests([]);
    setLeaveBalances([]);
    setFuelSlips([]);
    setMoneyRequests([]);
    setTripUpdates([]);
    setSelectedTrip(null);
    setPhoto(null);
    setQueuedActions([]);
    setQueuedCount(0);
    setOffline(false);
    setMessage({
      text: fileCleanupFailed
        ? 'Account access was revoked. App data was cleared, but a POD file could not be removed.'
        : 'Account access was revoked. Local app data has been cleared.',
      error: true,
    });
  }

  async function clearQueuedFiles() {
    const actions = await getQueuedActions();
    const fileUris = actions.map((action) => action.fileUri).filter((uri): uri is string => Boolean(uri));
    if (photo?.uri && !fileUris.includes(photo.uri)) fileUris.push(photo.uri);
    let failed = false;
    for (const uri of fileUris) {
      try {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      } catch {
        failed = true;
      }
    }
    return failed;
  }

  async function syncPendingActions(): Promise<'SYNCED' | 'PENDING' | 'REVOKED'> {
    if (syncing.current) return 'PENDING';
    syncing.current = true;
    let syncResult: 'SYNCED' | 'PENDING' | 'REVOKED' = 'SYNCED';
    try {
      const actions = await getQueuedActions();
      for (const action of actions) {
        if (action.status === 'NEEDS_ATTENTION') {
          syncResult = 'PENDING';
          break;
        }
        try {
          const body = JSON.parse(action.body) as Record<string, string | number | undefined>;
          let requestBody: BodyInit;
          if (action.fileUri) {
            const form = new FormData();
            Object.entries(body).forEach(([key, value]) => {
              if (value !== undefined) form.append(key, String(value));
            });
            form.append('file', {
              uri: action.fileUri,
              name: action.fileName ?? `pod-${Date.now()}.jpg`,
              type: action.fileType ?? 'image/jpeg',
            } as unknown as Blob);
            requestBody = form;
          } else {
            requestBody = JSON.stringify(body);
          }
          await api(action.path, {
            method: 'POST',
            body: requestBody,
            actionId: action.clientActionId,
          });
          if (action.fileUri) await FileSystem.deleteAsync(action.fileUri, { idempotent: true });
          await completeQueuedAction(action.clientActionId);
        } catch (error) {
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            await revokeLocalAccess();
            syncResult = 'REVOKED';
            break;
          }
          const requiresAttention = error instanceof ApiError
            && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
          const detail = error instanceof Error ? error.message : 'Sync failed.';
          await recordQueuedActionFailure(action.clientActionId, detail, requiresAttention);
          syncResult = 'PENDING';
          setMessage({
            text: requiresAttention
              ? `An offline action needs attention: ${detail}`
              : 'Some actions are saved offline and will retry when connected.',
            error: requiresAttention,
          });
          break;
        }
      }
      if (syncResult !== 'REVOKED') await refreshQueueState();
      return syncResult;
    } finally {
      syncing.current = false;
    }
  }

  async function submitQueuedAction(path: string, body: unknown, file?: {
    uri: string;
    name: string;
    type: string;
  }) {
    await enqueueAction({
      clientActionId: createActionId(),
      path,
      body,
      fileUri: file?.uri,
      fileName: file?.name,
      fileType: file?.type,
    });
    const syncResult = await syncPendingActions();
    if (syncResult === 'REVOKED') return 'Account access was revoked. Local app data has been cleared.';
    const remaining = await getQueuedActions();
    if (remaining.length === 0) return 'Action synced.';
    const blocked = remaining.find((action) => action.status === 'NEEDS_ATTENTION');
    return blocked
      ? `Action needs attention: ${blocked.lastError ?? blocked.path}`
      : 'Action saved on this device and will sync when connected.';
  }

  async function syncNow() {
    await runAction(async () => {
      return reconnectAndSync();
    });
  }

  async function reconnectAndSync() {
    try {
      await api('/auth/me');
      setOffline(false);
      await syncPendingActions();
      await refreshDriverData();
      const remaining = await getQueuedActions();
      return remaining.length === 0
        ? 'Everything is up to date.'
        : 'Sync attempt finished; some actions remain queued.';
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await revokeLocalAccess();
        return 'Account access was revoked. Local app data has been cleared.';
      }
      setOffline(true);
      return 'No connection. Saved data and queued actions remain on this device.';
    }
  }

  async function fetchAllTrips() {
    const trips: Trip[] = [];
    let page = 0;
    let totalPages = 1;
    while (page < totalPages) {
      const result = await api<Page<Trip>>(`/driver/mobile/trips?page=${page}&size=100`);
      if (!Array.isArray(result.content) || !Number.isInteger(result.totalPages) || result.totalPages < 0) {
        throw new Error('The server returned an invalid assigned-trips response.');
      }
      trips.push(...result.content);
      totalPages = result.totalPages;
      page += 1;
    }
    return trips;
  }

  async function runAction(action: () => Promise<string | void>, success?: string) {
    setLoading(true);
    setMessage(null);
    try {
      const result = await action();
      if (result || success) setMessage({ text: result ?? success! });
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
      const currentDriver = await connectDriver();
      await saveCache('driver-session', { user: result.user, driver: currentDriver });
      setUser(result.user);
      setPassword('');
    });
  }

  async function signOut() {
    const fileCleanupFailed = await clearQueuedFiles();
    await clearToken();
    await clearLocalData();
    setUser(null);
    setDriver(null);
    setTrips([]);
    setTimesheets([]);
    setLeaveTypes([]);
    setLeaveRequests([]);
    setLeaveBalances([]);
    setFuelSlips([]);
    setMoneyRequests([]);
    setTripUpdates([]);
    setSelectedTrip(null);
    setPhoto(null);
    setClockedIn(false);
    setOffline(false);
    setQueuedActions([]);
    setQueuedCount(0);
    setMessage(fileCleanupFailed
      ? { text: 'Signed out, but a POD file could not be removed from this device.', error: true }
      : null);
  }

  async function punch() {
    if (!driver) return;
    await runAction(async () => {
      const result = await submitQueuedAction('/driver/mobile/punch', {
        punch_type: clockedIn ? 'CLOCK_OUT' : 'CLOCK_IN',
        occurred_at: formatLocalDateTime(new Date()),
      });
      await refreshDriverData();
      return result;
    }, clockedIn ? 'Clocked out.' : 'Clocked in.');
  }

  async function updateTrip(trip: Trip, action: 'start' | 'end') {
    const reading = Number(odometer);
    if (!Number.isFinite(reading) || reading <= 0) {
      setMessage({ text: 'Enter a valid odometer reading first.', error: true });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction(
        `/driver/mobile/trips/${trip.id}/${action}`,
        { odometer: reading, occurredAt: formatLocalDateTime(new Date()) },
      );
      setOdometer('');
      await refreshDriverData();
      return result;
    }, action === 'start' ? 'Trip started.' : 'Trip ended.');
  }

  async function reportIncident() {
    if (selectedTrip === null || !description.trim()) {
      setMessage({ text: 'Choose a trip and enter an incident description.', error: true });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction(
        `/driver/mobile/trips/${selectedTrip}/incidents`,
        {
          incidentType,
          severity,
          description: description.trim(),
          occurredAt: formatLocalDateTime(new Date()),
        },
      );
      setDescription('');
      await refreshDriverData();
      return result;
    }, 'Incident reported.');
  }

  async function loadTripUpdates(tripId: number) {
    try {
      const updates = await api<TripUpdate[]>(`/driver/mobile/trips/${tripId}/updates`);
      setTripUpdates(updates);
      await saveCache(`trip-updates-${tripId}`, updates);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429) {
        const cachedUpdates = await readCache<TripUpdate[]>(`trip-updates-${tripId}`);
        if (cachedUpdates) {
          setTripUpdates(cachedUpdates);
          return;
        }
      }
      setMessage({
        text: error instanceof Error ? error.message : 'Could not load trip updates.',
        error: true,
      });
    }
  }

  async function submitTripUpdate() {
    if (selectedTrip === null || !progressNotes.trim()) {
      setMessage({ text: 'Select a trip and describe the update.', error: true });
      return;
    }
    const occurredAt = formatLocalDateTime(new Date());
    await runAction(async () => {
      const result = await submitQueuedAction(`/driver/mobile/trips/${selectedTrip}/updates`, {
          eventType: progressType,
          location: progressLocation.trim() || undefined,
          notes: progressNotes.trim(),
          occurredAt,
      });
      setProgressNotes('');
      setProgressLocation('');
      await loadTripUpdates(selectedTrip);
      return result;
    }, 'Trip update saved.');
  }

  async function submitMoneyRequest() {
    const amount = Number(moneyAmount);
    if (selectedTrip === null || !moneyReason.trim() || !Number.isFinite(amount) || amount <= 0) {
      setMessage({
        text: 'Select a trip, enter a valid amount, and explain the request.',
        error: true,
      });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction('/driver/mobile/money-requests', {
          tripId: selectedTrip,
          requestType: moneyRequestType,
          amount,
          currency: 'ZAR',
          reason: moneyReason.trim(),
      });
      setMoneyAmount('');
      setMoneyReason('');
      await refreshDriverData();
      return result;
    }, 'Money request submitted for approval.');
  }

  async function submitLeaveRequest() {
    if (!leaveTypeId || !leaveStartDate || !leaveEndDate || !leaveReason.trim()) {
      setMessage({ text: 'Choose a leave type, dates, and enter a reason.', error: true });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction('/driver/mobile/leave/requests', {
          leave_type_id: leaveTypeId,
          start_date: leaveStartDate,
          end_date: leaveEndDate,
          reason: leaveReason.trim(),
      });
      setLeaveReason('');
      await refreshDriverData();
      return result;
    }, 'Leave request submitted for approval.');
  }

  async function submitFuelSlip() {
    const quantity = Number(fuelQuantity);
    const unitPrice = Number(fuelUnitPrice);
    const odometerReading = Number(fuelOdometer);
    if (!selectedTrip || !fuelStation.trim() || !Number.isFinite(quantity) || quantity <= 0
      || !Number.isFinite(unitPrice) || unitPrice <= 0
      || !Number.isFinite(odometerReading) || odometerReading <= 0) {
      setMessage({
        text: 'Select a trip and enter the station, fuel quantity, unit price, and odometer.',
        error: true,
      });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction('/driver/mobile/fuel-slips', {
          tripId: selectedTrip,
          transactionDate: formatLocalDateTime(new Date()),
          fuelType: 'Diesel',
          quantity,
          unitPrice,
          odometerReading,
          stationName: fuelStation.trim(),
          receiptNumber: fuelReceipt.trim() || undefined,
      });
      setFuelQuantity('');
      setFuelUnitPrice('');
      setFuelOdometer('');
      setFuelStation('');
      setFuelReceipt('');
      await refreshDriverData();
      return result;
    }, 'Fuel slip submitted for office verification.');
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
    if (!result.canceled) {
      const directory = FileSystem.documentDirectory;
      if (!directory) {
        setMessage({ text: 'Could not access secure app storage for the POD photo.', error: true });
        return;
      }
      const source = result.assets[0];
      const durableUri = `${directory}driver-pod-${Date.now()}.jpg`;
      try {
        await FileSystem.copyAsync({ from: source.uri, to: durableUri });
        setPhoto({ ...source, uri: durableUri });
      } catch (error) {
        setMessage({
          text: error instanceof Error ? error.message : 'Could not save the POD photo on this device.',
          error: true,
        });
      }
    }
  }

  async function uploadPod() {
    if (selectedTrip === null || !photo) {
      setMessage({ text: 'Choose a trip and capture a POD photo first.', error: true });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction('/pods/scan', {
        tripId: selectedTrip,
        deliveryDate: formatLocalDate(new Date()),
        customerName: selectedTripRecord?.customerName ?? 'Delivery',
      }, {
        uri: photo.uri,
        name: photo.fileName ?? `pod-${Date.now()}.jpg`,
        type: photo.mimeType ?? 'image/jpeg',
      });
      setPhoto(null);
      return result;
    }, 'POD photo uploaded.');
  }

  async function discardQueuedAction(clientActionId: string) {
    Alert.alert(
      'Discard queued action?',
      'This permanently removes the unsynced action from this device.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: async () => {
            await completeQueuedAction(clientActionId);
            await refreshQueueState();
            await syncPendingActions();
          },
        },
      ],
    );
  }

  async function retryPendingAction(clientActionId: string) {
    await retryQueuedAction(clientActionId);
    await refreshQueueState();
    await syncPendingActions();
  }

  const selectedTripRecord = trips.find((trip) => trip.id === selectedTrip);
  const firstName = driver?.firstName ?? driver?.first_name;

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
              Hi, {firstName ?? user.email.split('@')[0]}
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
        <View style={styles.syncBar}>
          <Text style={styles.muted}>
            {offline ? 'OFFLINE · showing saved data' : 'ONLINE'}
            {queuedCount > 0 ? ` · ${queuedCount} action(s) not synced` : ''}
          </Text>
          <Button label="Sync now" onPress={syncNow} disabled={loading} secondary />
        </View>
        {queuedActions.map((action) => (
          <View key={action.clientActionId} style={styles.queuedAction}>
            <Text style={styles.errorText}>
              {action.status === 'NEEDS_ATTENTION'
                ? `Needs attention: ${action.lastError ?? action.path}`
                : `Waiting to sync: ${action.path}`}
            </Text>
            {action.status === 'NEEDS_ATTENTION' && (
              <View style={styles.podActions}>
                <Button
                  label="Retry"
                  onPress={() => retryPendingAction(action.clientActionId)}
                  secondary
                  fill
                />
                <Button
                  label="Discard"
                  onPress={() => discardQueuedAction(action.clientActionId)}
                  secondary
                  fill
                />
              </View>
            )}
          </View>
        ))}

        <View style={styles.clockCard}>
          <Text style={styles.sectionTitle}>Your shift</Text>
          <Text style={styles.status}>{clockedIn ? 'CLOCKED IN' : 'CLOCKED OUT'}</Text>
          <Button
            label={hasQueuedAction('/driver/mobile/punch')
              ? 'Clock action waiting to sync'
              : clockedIn ? 'Clock out' : 'Clock in'}
            onPress={punch}
            disabled={loading || hasQueuedAction('/driver/mobile/punch')}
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
                onPress={() => {
                  setSelectedTrip(trip.id);
                  void loadTripUpdates(trip.id);
                }}
                style={[styles.tripCard, selectedTrip === trip.id && styles.selectedTrip]}
              >
                <View style={styles.tripHeading}>
                  <Text style={styles.tripNumber}>
                    {trip.tripNumber ?? `Trip ${trip.id}`}
                  </Text>
                  <Text style={styles.badge}>{status.replace(/_/g, ' ')}</Text>
                </View>
                <Text style={styles.muted}>{trip.customerName ?? 'Assigned trip'}</Text>
                {(trip.originLocation || trip.destinationLocation || trip.loadNumber) && (
                  <Text style={styles.muted}>
                    {[trip.loadNumber, trip.originLocation, trip.destinationLocation]
                      .filter(Boolean)
                      .join('  ·  ')}
                  </Text>
                )}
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
                      disabled={loading || hasQueuedAction(`/driver/mobile/trips/${trip.id}/${canStart ? 'start' : 'end'}`)}
                    />
                  </View>
                )}
              </Pressable>
            );
          })
        )}

        <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Trip progress update</Text>
            <Text style={styles.muted}>Select a trip above before adding an update.</Text>
            <ChoiceRow
              values={['ARRIVAL', 'LOADING', 'DELAY', 'CHECKPOINT', 'DRIVER_NOTE']}
              value={progressType}
              onChange={setProgressType}
            />
            <TextInput
              placeholder="Location (optional)"
              placeholderTextColor="#8b9bb1"
              style={styles.input}
              value={progressLocation}
              onChangeText={setProgressLocation}
            />
            <TextInput
              multiline
              placeholder="What is happening?"
              placeholderTextColor="#8b9bb1"
              style={[styles.input, styles.descriptionInput]}
              value={progressNotes}
              onChangeText={setProgressNotes}
            />
            <Button label="Save trip update" onPress={submitTripUpdate} disabled={loading} />
            {tripUpdates.slice(0, 5).map((update) => (
              <Text key={update.id} style={styles.muted}>
                {update.eventType} · {update.occurredAt.replace('T', ' ').slice(0, 16)}
                {update.location ? ` · ${update.location}` : ''}{update.notes ? ` — ${update.notes}` : ''}
              </Text>
            ))}
        </View>

        <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Request trip money</Text>
            <Text style={styles.muted}>
              Requests are sent for approval. Submitting does not issue a payment.
            </Text>
            <ChoiceRow
              values={['FOOD', 'SLEEPOUT', 'HOTEL_BNB', 'OTHER']}
              value={moneyRequestType}
              onChange={setMoneyRequestType}
            />
            <TextInput
              keyboardType="decimal-pad"
              placeholder="Amount (ZAR)"
              placeholderTextColor="#8b9bb1"
              style={styles.input}
              value={moneyAmount}
              onChangeText={setMoneyAmount}
            />
            <TextInput
              multiline
              placeholder="Reason"
              placeholderTextColor="#8b9bb1"
              style={[styles.input, styles.descriptionInput]}
              value={moneyReason}
              onChangeText={setMoneyReason}
            />
            <Button label="Request money" onPress={submitMoneyRequest} disabled={loading} />
            {moneyRequests.slice(0, 5).map((request) => (
              <Text key={request.id} style={styles.muted}>
                {request.requestType} · {request.currency} {request.amount.toFixed(2)} · {request.status}
              </Text>
            ))}
        </View>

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
          <Text style={styles.sectionTitle}>Fuel slip</Text>
          <Text style={styles.muted}>
            Select the trip above. Receipts are recorded for office verification; no photo is required.
          </Text>
          <TextInput
            keyboardType="decimal-pad"
            placeholder="Fuel quantity (litres)"
            placeholderTextColor="#8b9bb1"
            style={styles.input}
            value={fuelQuantity}
            onChangeText={setFuelQuantity}
          />
          <TextInput
            keyboardType="decimal-pad"
            placeholder="Price per litre"
            placeholderTextColor="#8b9bb1"
            style={styles.input}
            value={fuelUnitPrice}
            onChangeText={setFuelUnitPrice}
          />
          <TextInput
            keyboardType="decimal-pad"
            placeholder="Odometer reading"
            placeholderTextColor="#8b9bb1"
            style={styles.input}
            value={fuelOdometer}
            onChangeText={setFuelOdometer}
          />
          <TextInput
            placeholder="Fuel station"
            placeholderTextColor="#8b9bb1"
            style={styles.input}
            value={fuelStation}
            onChangeText={setFuelStation}
          />
          <TextInput
            placeholder="Receipt number (optional)"
            placeholderTextColor="#8b9bb1"
            style={styles.input}
            value={fuelReceipt}
            onChangeText={setFuelReceipt}
          />
          <Button label="Submit fuel slip" onPress={submitFuelSlip} disabled={loading} />
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Leave</Text>
          {leaveBalances.map((balance) => (
            <Text key={`${balance.leaveTypeId}-${balance.year}`} style={styles.muted}>
              {balance.leaveType}: {balance.remainingDays ?? 0} days remaining
            </Text>
          ))}
          {leaveTypes.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>Leave type</Text>
              <ChoiceRow
                values={leaveTypes.map((type) => type.name)}
                value={leaveTypes.find((type) => type.id === leaveTypeId)?.name ?? ''}
                onChange={(name) => {
                  const chosen = leaveTypes.find((type) => type.name === name);
                  setLeaveTypeId(chosen?.id ?? null);
                }}
              />
              <TextInput
                placeholder="Start date (YYYY-MM-DD)"
                placeholderTextColor="#8b9bb1"
                style={styles.input}
                value={leaveStartDate}
                onChangeText={setLeaveStartDate}
              />
              <TextInput
                placeholder="End date (YYYY-MM-DD)"
                placeholderTextColor="#8b9bb1"
                style={styles.input}
                value={leaveEndDate}
                onChangeText={setLeaveEndDate}
              />
              <TextInput
                placeholder="Reason"
                placeholderTextColor="#8b9bb1"
                style={styles.input}
                value={leaveReason}
                onChangeText={setLeaveReason}
              />
              <Button label="Request leave" onPress={submitLeaveRequest} disabled={loading} />
            </>
          )}
          {leaveRequests.slice(0, 4).map((request) => (
            <Text key={request.id} style={styles.muted}>
              {request.leaveType}: {request.startDate} – {request.endDate} · {request.status}
            </Text>
          ))}
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Timesheets · last 3 months</Text>
          {timesheets.length === 0 ? (
            <Text style={styles.muted}>No timesheet entries in this period.</Text>
          ) : timesheets.map((entry) => (
            <Text key={entry.id} style={styles.muted}>
              {entry.entry_date ?? 'Date unavailable'} · {entry.clock_in_time?.slice(11, 16) ?? '—'}
              {' – '}{entry.clock_out_time?.slice(11, 16) ?? 'In progress'}
              {' · '}{entry.total_hours ?? 0} logged hours
            </Text>
          ))}
          <Text style={styles.fieldLabel}>Overtime is not calculated; logged hours only.</Text>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Fuel slip history</Text>
          {fuelSlips.slice(0, 5).map((slip) => (
            <Text key={slip.id} style={styles.muted}>
              {slip.stationName ?? slip.slipNumber ?? 'Fuel entry'} · {slip.quantity ?? 0} L
              {' · '}{slip.verificationDate ? 'Verified' : 'Awaiting office verification'}
            </Text>
          ))}
          {fuelSlips.length === 0 && <Text style={styles.muted}>No fuel slips recorded.</Text>}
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
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#172439',
    padding: 12,
    borderRadius: 12,
  },
  queuedAction: { backgroundColor: '#3a2024', padding: 12, borderRadius: 10, gap: 8 },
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
