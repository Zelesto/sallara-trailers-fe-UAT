import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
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
import * as Location from 'expo-location';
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
import {
  formatTripDate,
  leaveTypesWithAvailableBalance,
  partitionTrips,
  tripDate,
} from './src/driverPresentation';
import IssueReportControl from './src/IssueReportControl';
import { clearIssueDiagnostics, startIssueConsoleCapture } from './src/issueDiagnostics';
import sallaraWordmark from './assets/sallara-wordmark.png';

type Message = { text: string; error?: boolean } | null;
type Page<T> = { content: T[]; totalPages: number };
type DriverScreen = 'home' | 'clock' | 'trips' | 'tripDetail' | 'incident';
type TripAction = 'fuel' | 'incident' | 'pod' | 'updates' | 'money' | null;
type IconName = ComponentProps<typeof Ionicons>['name'];
type CachedSession = { user: User; driver: Driver };
type CachedDriverData = {
  trips: Trip[];
  clockedIn: boolean;
  onBreak?: boolean;
  timesheets: TimesheetEntry[];
  leaveTypes: LeaveType[];
  leaveRequests: LeaveRequest[];
  leaveBalances: LeaveBalance[];
  fuelSlips: FuelSlip[];
  moneyRequests: MoneyRequest[];
};

const palette = {
  orange: '#FD7500',
  orangeSoft: '#FFF1E7',
  ink: '#242A31',
  muted: '#667085',
  page: '#F7F7F8',
  surface: '#FFFFFF',
  border: '#E4E7EC',
  success: '#17814B',
  warning: '#B54708',
  danger: '#B42318',
};

function formatLocalDateTime(date: Date) {
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  return `${day}T${time}`;
}

function formatLocalDate(date: Date) {
  return formatLocalDateTime(date).slice(0, 10);
}

async function getRequiredLocation() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Location permission is required to sign in and record attendance.');
  if (!await Location.hasServicesEnabledAsync()) throw new Error('Turn on location services and try again.');
  const position = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Could not obtain a location fix. Try again.')), 20000)),
  ]);
  const { latitude, longitude } = position.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('Could not obtain a valid location fix. Try again.');
  }
  return { latitude, longitude };
}

function actionGroup(path: string, clientActionId: string) {
  if (path === '/pods/scan' || path === '/driver/mobile/fuel-slips') return clientActionId;
  const trip = path.match(/^\/driver\/mobile\/trips\/(\d+)\//);
  return trip ? `trip:${trip[1]}` : path;
}

export default function App() {
  const screenCaptureRef = useRef<ComponentRef<typeof View>>(null);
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
  const [onBreak, setOnBreak] = useState(false);
  const [screen, setScreen] = useState<DriverScreen>('home');
  const [tripAction, setTripAction] = useState<TripAction>(null);
  const [showLeaveRequest, setShowLeaveRequest] = useState(false);
  const [showCompletedTrips, setShowCompletedTrips] = useState(false);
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
  const [incidentLocation, setIncidentLocation] = useState('');
  const [requiresAssistance, setRequiresAssistance] = useState(false);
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

  useEffect(() => startIssueConsoleCapture(), []);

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
    const startDate = new Date(today.getFullYear(), today.getMonth() - 3, 1);
    const lastDay = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0).getDate();
    startDate.setDate(Math.min(today.getDate(), lastDay));
    const dateParam = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    try {
      const results = await Promise.allSettled([
        fetchAllTrips(),
        api<TimesheetEntry | null>('/driver/mobile/timesheets/active'),
        api<TimesheetEntry[]>(
          `/driver/mobile/timesheets?startDate=${dateParam(startDate)}&endDate=${dateParam(today)}`,
        ),
        api<LeaveType[]>('/driver/mobile/leave/types'),
        api<LeaveRequest[]>('/driver/mobile/leave/requests'),
        api<LeaveBalance[]>('/driver/mobile/leave/balances'),
        api<FuelSlip[]>('/driver/mobile/fuel-slips'),
        api<MoneyRequest[]>('/driver/mobile/money-requests'),
      ]);
      const rejected = results.filter((result) => result.status === 'rejected');
      const unauthorized = rejected.find((result) => result.reason instanceof ApiError && result.reason.status === 401);
      if (unauthorized) throw unauthorized.reason;
      const cached = await readCache<CachedDriverData>('driver-data');
      const [tripsResult, activeResult, timesheetsResult, typesResult, requestsResult, balancesResult, slipsResult, moneyResult] = results;
      const active = activeResult.status === 'fulfilled' ? activeResult.value : undefined;
      const data: CachedDriverData = {
        trips: tripsResult.status === 'fulfilled' ? tripsResult.value : cached?.trips ?? [],
        clockedIn: activeResult.status === 'fulfilled' ? Boolean(active) : cached?.clockedIn ?? false,
        onBreak: activeResult.status === 'fulfilled' ? active?.punch_status === 'ON_BREAK' : cached?.onBreak ?? false,
        timesheets: timesheetsResult.status === 'fulfilled' ? timesheetsResult.value : cached?.timesheets ?? [],
        leaveTypes: typesResult.status === 'fulfilled' ? typesResult.value : cached?.leaveTypes ?? [],
        leaveRequests: requestsResult.status === 'fulfilled' ? requestsResult.value : cached?.leaveRequests ?? [],
        leaveBalances: balancesResult.status === 'fulfilled' ? balancesResult.value : cached?.leaveBalances ?? [],
        fuelSlips: slipsResult.status === 'fulfilled' ? slipsResult.value : cached?.fuelSlips ?? [],
        moneyRequests: moneyResult.status === 'fulfilled' ? moneyResult.value : cached?.moneyRequests ?? [],
      };
      applyDriverData(data);
      await saveCache('driver-data', data);
      setOffline(activeResult.status === 'rejected');
      if (rejected.length) {
        const detail = rejected[0].reason instanceof Error ? rejected[0].reason.message : 'Server request failed.';
        setMessage({ text: `Some data could not be refreshed: ${detail}`, error: true });
      }
      return rejected.length === 0;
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
      return false;
    }
  }

  function applyDriverData(data: CachedDriverData) {
    setTrips(data.trips);
    setClockedIn(data.clockedIn);
    setOnBreak(data.onBreak ?? false);
    setTimesheets(data.timesheets);
    setLeaveTypes(data.leaveTypes);
    const availableTypes = leaveTypesWithAvailableBalance(data.leaveTypes, data.leaveBalances);
    setLeaveTypeId((current) => availableTypes.some((type) => type.id === current)
      ? current
      : availableTypes[0]?.id ?? null);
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
    setScreen('home');
    setTripAction(null);
    setShowLeaveRequest(false);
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
      const blockedGroups = new Set<string>();
      for (const action of actions) {
        const group = actionGroup(action.path, action.clientActionId);
        if (action.status === 'NEEDS_ATTENTION') {
          syncResult = 'PENDING';
          blockedGroups.add(group);
          continue;
        }
        if (blockedGroups.has(group)) continue;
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
          await completeQueuedAction(action.clientActionId);
          if (action.fileUri) {
            try {
              await FileSystem.deleteAsync(action.fileUri, { idempotent: true });
            } catch {
              setMessage({ text: 'POD synced, but its local photo could not be removed.', error: true });
            }
          }
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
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
              : `Some actions are saved and will retry: ${detail}`,
            error: requiresAttention,
          });
          if (!requiresAttention && (!(error instanceof ApiError) || error.status < 500)) break;
          blockedGroups.add(group);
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
    const clientActionId = createActionId();
    await enqueueAction({
      clientActionId,
      path,
      body,
      fileUri: file?.uri,
      fileName: file?.name,
      fileType: file?.type,
    });
    const syncResult = await syncPendingActions();
    if (syncResult === 'REVOKED') return 'Account access was revoked. Local app data has been cleared.';
    const remaining = await getQueuedActions();
    const pending = remaining.find((action) => action.clientActionId === clientActionId);
    if (!pending) return 'Action synced.';
    return pending.status === 'NEEDS_ATTENTION'
      ? `Action needs attention: ${pending.lastError ?? pending.path}`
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
      const result = await syncPendingActions();
      if (result === 'REVOKED') return 'Account access was revoked. Local app data has been cleared.';
      const refreshed = await refreshDriverData();
      const remaining = await getQueuedActions();
      if (!refreshed) return 'Some data could not be refreshed. Try syncing again.';
      return remaining.length === 0
        ? 'Everything is up to date.'
        : 'Sync attempt finished; some actions remain queued.';
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await revokeLocalAccess();
        return 'Account access was revoked. Local app data has been cleared.';
      }
      setOffline(true);
      const detail = error instanceof Error ? error.message : 'Connection failed.';
      return `Sync failed: ${detail} Saved data and queued actions remain on this device.`;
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
      if (result || success) {
        const text = result ?? success!;
        setMessage((current) => current?.error ? current : {
          text,
          error: text.startsWith('Action needs attention:') || text.startsWith('Some data could not')
            || text.startsWith('Sync failed:'),
        });
      }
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
      const location = await getRequiredLocation();
      const result = await api<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, mobileLocation: location }),
        authenticated: false,
      });
      if (!result.token || !result.user) {
        throw new Error('The server returned an invalid sign-in response.');
      }
      clearIssueDiagnostics();
      await saveToken(result.token);
      const currentDriver = await connectDriver();
      await saveCache('driver-session', { user: result.user, driver: currentDriver });
      setUser(result.user);
      setPassword('');
    });
  }

  async function signOut() {
    clearIssueDiagnostics();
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
    setScreen('home');
    setTripAction(null);
    setShowLeaveRequest(false);
    setPhoto(null);
    setClockedIn(false);
    setOffline(false);
    setQueuedActions([]);
    setQueuedCount(0);
    setMessage(fileCleanupFailed
      ? { text: 'Signed out, but a POD file could not be removed from this device.', error: true }
      : null);
  }

  async function punch(punchType: 'CLOCK_IN' | 'CLOCK_OUT' | 'BREAK_START' | 'BREAK_END') {
    if (!driver) return;
    await runAction(async () => {
      const location = await getRequiredLocation();
      const result = await submitQueuedAction('/timesheet/punch', {
        driver_id: driver.id,
        punch_type: punchType,
        location: 'Driver App GPS',
        ...location,
        occurred_at: formatLocalDateTime(new Date()),
      });
      await refreshDriverData();
      return result;
    }, {
      CLOCK_IN: 'Clocked in.',
      CLOCK_OUT: 'Clocked out.',
      BREAK_START: 'Break started.',
      BREAK_END: 'Break ended.',
    }[punchType]);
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
      if (action === 'end') setTripAction('pod');
      return result;
    }, action === 'start' ? 'Trip started.' : 'Trip ended.');
  }

  async function reportIncident(tripId: number | null = selectedTrip) {
    if (!description.trim()) {
      setMessage({ text: 'Enter an incident description.', error: true });
      return;
    }
    if (tripId === null && !assignedVehicleId) {
      setMessage({
        text: 'No vehicle is assigned to your driver profile. Contact dispatch before reporting a standalone incident.',
        error: true,
      });
      return;
    }
    await runAction(async () => {
      const path = tripId === null
        ? '/driver/mobile/incidents'
        : `/driver/mobile/trips/${tripId}/incidents`;
      const result = await submitQueuedAction(path, {
        incidentType,
        severity,
        description: description.trim(),
        location: incidentLocation.trim() || undefined,
        requiresAssistance,
        occurredAt: formatLocalDateTime(new Date()),
      });
      setDescription('');
      setIncidentLocation('');
      setRequiresAssistance(false);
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
    if (!driver) {
      setMessage({ text: 'Your driver profile is not available. Sign in again.', error: true });
      return;
    }
    if (!leaveTypeId || !leaveStartDate || !leaveEndDate || !leaveReason.trim()) {
      setMessage({ text: 'Choose a leave type, dates, and enter a reason.', error: true });
      return;
    }
    if (!availableLeaveTypes.some((type) => type.id === leaveTypeId)) {
      setMessage({ text: 'You do not have an available balance for that leave type.', error: true });
      return;
    }
    if (leaveEndDate < leaveStartDate) {
      setMessage({ text: 'The leave end date must be on or after the start date.', error: true });
      return;
    }
    await runAction(async () => {
      const result = await submitQueuedAction('/leave/request', {
          driver_id: driver.id,
          leave_type_id: leaveTypeId,
          start_date: leaveStartDate,
          end_date: leaveEndDate,
          reason: leaveReason.trim(),
      });
      setLeaveReason('');
      setShowLeaveRequest(false);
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
      setTripAction(null);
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
  const tripGroups = partitionTrips(trips);
  const availableLeaveTypes = leaveTypesWithAvailableBalance(leaveTypes, leaveBalances);
  const firstName = driver?.firstName ?? driver?.first_name;
  const assignedVehicleId = driver?.assignedVehicleId ?? driver?.assigned_vehicle_id;

  function openTrip(trip: Trip) {
    setSelectedTrip(trip.id);
    setTripAction(null);
    setScreen('tripDetail');
    void loadTripUpdates(trip.id);
  }

  function renderTripCard(trip: Trip) {
    const status = String(trip.status ?? 'ASSIGNED').replace(/_/g, ' ');
    return (
      <Pressable
        key={trip.id}
        accessibilityRole="button"
        accessibilityLabel={`Open ${trip.tripNumber ?? `trip ${trip.id}`}`}
        onPress={() => openTrip(trip)}
        style={styles.tripCard}
      >
        <View style={styles.tripHeading}>
          <Text style={styles.tripNumber}>{trip.tripNumber ?? `Trip ${trip.id}`}</Text>
          <Text style={styles.badge}>{status}</Text>
        </View>
        <Text style={styles.routeText}>
          {trip.originLocation ?? trip.originCity ?? 'Origin pending'}
          {'  →  '}
          {trip.destinationLocation ?? trip.destinationCity ?? 'Destination pending'}
        </Text>
        <View style={styles.tripFooter}>
          <Text style={styles.muted}>{formatTripDate(tripDate(trip))}</Text>
          <Ionicons name="chevron-forward" size={18} color={palette.muted} />
        </View>
      </Pressable>
    );
  }

  if (!user || !driver) {
    return (
      <View style={styles.loginPage}>
        <StatusBar style="dark" />
        <Image source={sallaraWordmark} style={styles.loginLogo} resizeMode="contain" accessibilityLabel="Sallara Nationwide Logistics" />
        <Text style={styles.title}>Driver sign in</Text>
        <Text style={styles.subtitle}>Use your Sallara driver account to continue.</Text>
        <TextInput
          autoCapitalize="none"
          keyboardType="default"
          placeholder="Email, phone, or ID number"
          placeholderTextColor={palette.muted}
          style={styles.input}
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          placeholder="Password"
          placeholderTextColor={palette.muted}
          secureTextEntry
          style={styles.input}
          value={password}
          onChangeText={setPassword}
        />
        {message && <Text style={styles.errorText}>{message.text}</Text>}
        <Button label="Sign in" onPress={signIn} disabled={loading || !email || !password} />
        {loading && <ActivityIndicator color={palette.orange} style={styles.spinner} />}
        <Text style={styles.footer}>Secure driver access</Text>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <StatusBar style="dark" />
      <View ref={screenCaptureRef} collapsable={false} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          {screen === 'home' ? (
            <Image source={sallaraWordmark} style={styles.headerLogo} resizeMode="contain" accessibilityLabel="Sallara" />
          ) : (
            <IconButton
              icon="arrow-back-outline"
              label="Go back"
              onPress={() => {
                if (screen === 'tripDetail') setScreen('trips');
                else setScreen('home');
              }}
            />
          )}
          <View style={styles.headerTitle}>
            <Text style={styles.eyebrow}>SALLARA DRIVER</Text>
            <Text style={styles.screenTitle}>
              {screen === 'home' ? `Hello, ${firstName ?? user.email.split('@')[0]}` : {
                clock: 'Clock & leave',
                trips: 'My trips',
                tripDetail: 'Trip details',
                incident: 'Report incident',
                home: 'Driver',
              }[screen]}
            </Text>
          </View>
          {screen === 'home' && (
            <IconButton icon="log-out-outline" label="Sign out" onPress={signOut} />
          )}
        </View>

        {message && (
          <Text style={message.error ? styles.errorBanner : styles.successBanner}>
            {message.text}
          </Text>
        )}
        {screen === 'home' && (
          <View style={styles.featureList}>
            <FeatureTile
              icon="time-outline"
              title="Clock & leave"
              subtitle={hasQueuedAction('/timesheet/punch') ? 'Punch pending sync' : offline ? 'Status unverified' : onBreak ? 'On break' : clockedIn ? 'Clocked in' : 'Clocked out'}
              onPress={() => setScreen('clock')}
            />
            <FeatureTile
              icon="car-outline"
              title="My trips"
              subtitle={`${partitionTrips(trips).openTrips.length} open trip(s)`}
              onPress={() => setScreen('trips')}
            />
            <FeatureTile
              icon="warning-outline"
              title="Report an incident"
              subtitle="Driver or assigned vehicle · no trip required"
              onPress={() => {
                setSelectedTrip(null);
                setScreen('incident');
              }}
            />
          </View>
        )}
        {screen === 'home' && (
          <View style={styles.syncBar}>
            <View style={styles.syncCopy}>
              <Ionicons name={offline ? 'cloud-offline-outline' : 'cloud-done-outline'} size={20}
                color={offline ? palette.warning : palette.success} />
              <Text style={styles.muted}>
                {offline ? 'Offline mode' : 'Connected'}
                {queuedCount > 0 ? ` · ${queuedCount} action(s) waiting to sync` : ''}
              </Text>
            </View>
            <IconButton icon="sync-outline" label="Sync now" onPress={syncNow} disabled={loading} />
          </View>
        )}
        {screen === 'home' && queuedActions.map((action) => (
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

        {screen === 'clock' && (
          <View style={styles.clockCard}>
            <Text style={styles.eyebrow}>TODAY'S SHIFT</Text>
            <Text style={styles.status}>
              {queuedActions.some((action) => action.path === '/timesheet/punch')
                ? 'PUNCH PENDING SYNC'
                : offline
                  ? 'STATUS UNVERIFIED'
                  : onBreak
                    ? 'ON BREAK'
                    : clockedIn
                      ? 'CLOCKED IN'
                      : 'CLOCKED OUT'}
            </Text>
            <View style={styles.buttonRow}>
              <Button
                label={clockedIn ? 'Clock out' : 'Clock in'}
                icon={clockedIn ? 'log-out-outline' : 'log-in-outline'}
                onPress={() => punch(clockedIn ? 'CLOCK_OUT' : 'CLOCK_IN')}
                disabled={loading || hasQueuedAction('/timesheet/punch')}
                fill
              />
              <Button
                label={onBreak ? 'End break' : 'Start break'}
                icon={onBreak ? 'play-outline' : 'cafe-outline'}
                onPress={() => punch(onBreak ? 'BREAK_END' : 'BREAK_START')}
                disabled={loading || !clockedIn || hasQueuedAction('/timesheet/punch')}
                secondary
                fill
              />
            </View>
            {offline && <Text style={styles.muted}>Server status is unverified while offline; queued punches sync when connected.</Text>}
            {!clockedIn && <Text style={styles.muted}>Clock in before starting a break.</Text>}
          </View>
        )}

        {screen === 'trips' && (
          <>
            <Text style={styles.sectionTitle}>Open trips ({tripGroups.openTrips.length})</Text>
            {tripGroups.openTrips.length === 0
              ? <Text style={styles.emptyState}>No open trips are currently assigned to you.</Text>
              : tripGroups.openTrips.map(renderTripCard)}
            {tripGroups.completedTrips.length > 0 && (
              <View style={styles.formCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${showCompletedTrips ? 'Hide' : 'Show'} completed trips`}
                  onPress={() => setShowCompletedTrips((value) => !value)}
                  style={styles.tripHeading}
                >
                  <Text style={styles.sectionTitle}>Completed trips ({tripGroups.completedTrips.length})</Text>
                  <Ionicons name={showCompletedTrips ? 'chevron-up' : 'chevron-down'} size={20} color={palette.ink} />
                </Pressable>
                {showCompletedTrips && tripGroups.completedTrips.map(renderTripCard)}
              </View>
            )}
          </>
        )}

        {screen === 'tripDetail' && selectedTripRecord && (
          <>
        <View style={styles.formCard}>
              <View style={styles.tripHeading}>
                <Text style={styles.tripNumber}>{selectedTripRecord.tripNumber ?? `Trip ${selectedTripRecord.id}`}</Text>
                <Text style={styles.badge}>{String(selectedTripRecord.status ?? '').replace(/_/g, ' ')}</Text>
              </View>
              <Text style={styles.routeText}>
                {selectedTripRecord.originLocation ?? selectedTripRecord.originCity ?? 'Origin pending'}
                {'  →  '}
                {selectedTripRecord.destinationLocation ?? selectedTripRecord.destinationCity ?? 'Destination pending'}
              </Text>
              <Text style={styles.muted}>{formatTripDate(tripDate(selectedTripRecord))}</Text>
              {selectedTripRecord.loadNumber && <Text style={styles.muted}>Load {selectedTripRecord.loadNumber}</Text>}
            </View>
            {(['ASSIGNED', 'PLANNED'].includes(String(selectedTripRecord.status ?? '').toUpperCase())
              || String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS') && (
              <View style={styles.formCard}>
                <Text style={styles.sectionTitle}>
                  {String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS' ? 'End trip' : 'Start trip'}
                </Text>
                <TextInput
                  keyboardType="decimal-pad"
                  placeholder="Current odometer reading"
                  placeholderTextColor={palette.muted}
                  style={styles.input}
                  value={odometer}
                  onChangeText={setOdometer}
                />
                {String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS' && (
                  <Button label="Quick POD scan" icon="camera-outline" onPress={() => setTripAction('pod')} secondary />
                )}
                <Button
                  label={String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS' ? 'End trip' : 'Start trip'}
                  icon={String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS' ? 'checkmark-done-outline' : 'play-circle-outline'}
                  onPress={() => updateTrip(
                    selectedTripRecord,
                    String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS' ? 'end' : 'start',
                  )}
                  disabled={loading || hasQueuedAction(
                    `/driver/mobile/trips/${selectedTripRecord.id}/${String(selectedTripRecord.status ?? '').toUpperCase() === 'IN_PROGRESS' ? 'end' : 'start'}`,
                  )}
                />
              </View>
            )}
            <View style={styles.formCard}>
              <Text style={styles.sectionTitle}>Trip actions</Text>
              <View style={styles.actionGrid}>
                <ActionTile icon="receipt-outline" label="Fuel slip" onPress={() => setTripAction('fuel')} />
                <ActionTile icon="warning-outline" label="Incident" onPress={() => setTripAction('incident')} />
                <ActionTile icon="document-text-outline" label="POD / documents" onPress={() => setTripAction('pod')} />
                <ActionTile icon="navigate-outline" label="Trip update" onPress={() => setTripAction('updates')} />
                <ActionTile icon="cash-outline" label="Money request" onPress={() => setTripAction('money')} />
              </View>
            </View>
          </>
        )}

        {screen === 'tripDetail' && tripAction === 'updates' && (
        <View style={styles.formCard}>
            <Text style={styles.sectionTitle}>Trip progress update</Text>
            <Text style={styles.muted}>Updates are linked to this trip.</Text>
            <ChoiceRow
              values={['ARRIVAL', 'LOADING', 'DELAY', 'CHECKPOINT', 'DRIVER_NOTE']}
              value={progressType}
              onChange={setProgressType}
            />
            <TextInput
              placeholder="Location (optional)"
              placeholderTextColor={palette.muted}
              style={styles.input}
              value={progressLocation}
              onChangeText={setProgressLocation}
            />
            <TextInput
              multiline
              placeholder="What is happening?"
              placeholderTextColor={palette.muted}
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
        )}

        {screen === 'tripDetail' && tripAction === 'money' && (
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
              placeholderTextColor={palette.muted}
              style={styles.input}
              value={moneyAmount}
              onChangeText={setMoneyAmount}
            />
            <TextInput
              multiline
              placeholder="Reason"
              placeholderTextColor={palette.muted}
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
        )}

        {(screen === 'tripDetail' && tripAction === 'incident')
          || screen === 'incident' ? (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Report incident</Text>
          {screen === 'incident' && (
            <Text style={styles.muted}>
              Driver: {firstName} · Assigned vehicle: {assignedVehicleId ?? 'none'}
            </Text>
          )}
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
            placeholder="Location (optional)"
            placeholderTextColor={palette.muted}
            style={styles.input}
            value={incidentLocation}
            onChangeText={setIncidentLocation}
          />
          <TextInput
            multiline
            placeholder="Describe what happened"
            placeholderTextColor={palette.muted}
            style={[styles.input, styles.descriptionInput]}
            value={description}
            onChangeText={setDescription}
          />
          <Button
            label={requiresAssistance ? 'Assistance requested' : 'Request immediate assistance'}
            icon={requiresAssistance ? 'checkmark-circle' : 'alert-circle-outline'}
            onPress={() => setRequiresAssistance((value) => !value)}
            secondary={!requiresAssistance}
          />
          <Button
            label="Submit incident"
            icon="send-outline"
            onPress={() => reportIncident(screen === 'incident' ? null : selectedTrip)}
            disabled={loading || (screen === 'incident' && !assignedVehicleId)}
          />
        </View>
        ) : null}

        {screen === 'tripDetail' && tripAction === 'fuel' && (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Fuel slip</Text>
          <Text style={styles.muted}>
          This slip is linked to the selected trip and sent for office verification.
          </Text>
          <TextInput
            keyboardType="decimal-pad"
            placeholder="Fuel quantity (litres)"
            placeholderTextColor={palette.muted}
            style={styles.input}
            value={fuelQuantity}
            onChangeText={setFuelQuantity}
          />
          <TextInput
            keyboardType="decimal-pad"
            placeholder="Price per litre"
            placeholderTextColor={palette.muted}
            style={styles.input}
            value={fuelUnitPrice}
            onChangeText={setFuelUnitPrice}
          />
          <TextInput
            keyboardType="decimal-pad"
            placeholder="Odometer reading"
            placeholderTextColor={palette.muted}
            style={styles.input}
            value={fuelOdometer}
            onChangeText={setFuelOdometer}
          />
          <TextInput
            placeholder="Fuel station"
            placeholderTextColor={palette.muted}
            style={styles.input}
            value={fuelStation}
            onChangeText={setFuelStation}
          />
          <TextInput
            placeholder="Receipt number (optional)"
            placeholderTextColor={palette.muted}
            style={styles.input}
            value={fuelReceipt}
            onChangeText={setFuelReceipt}
          />
          <Button label="Submit fuel slip" onPress={submitFuelSlip} disabled={loading} />
        </View>
        )}

        {screen === 'clock' && (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Leave</Text>
          {availableLeaveTypes.map((type) => {
            const balance = leaveBalances.find((item) => item.leaveTypeId === type.id);
            return (
            <Text key={type.id} style={styles.muted}>
              {type.name}: {balance?.remainingDays ?? 0} days available
            </Text>
            );
          })}
          {availableLeaveTypes.length === 0 && (
            <Text style={styles.muted}>No leave balance is currently available to request.</Text>
          )}
          <Button
            label={showLeaveRequest ? 'Hide leave options' : '+ Apply for leave'}
            icon={showLeaveRequest ? 'close-outline' : 'add-circle-outline'}
            onPress={() => setShowLeaveRequest((value) => !value)}
            secondary={!showLeaveRequest}
          />
          {showLeaveRequest && availableLeaveTypes.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>Leave type</Text>
              <ChoiceRow
                values={availableLeaveTypes.map((type) => type.name)}
                value={availableLeaveTypes.find((type) => type.id === leaveTypeId)?.name ?? ''}
                onChange={(name) => {
                  const chosen = availableLeaveTypes.find((type) => type.name === name);
                  setLeaveTypeId(chosen?.id ?? null);
                }}
              />
              <TextInput
                placeholder="Start date (YYYY-MM-DD)"
                placeholderTextColor={palette.muted}
                style={styles.input}
                value={leaveStartDate}
                onChangeText={setLeaveStartDate}
              />
              <TextInput
                placeholder="End date (YYYY-MM-DD)"
                placeholderTextColor={palette.muted}
                style={styles.input}
                value={leaveEndDate}
                onChangeText={setLeaveEndDate}
              />
              <TextInput
                placeholder="Reason"
                placeholderTextColor={palette.muted}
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
        )}

        {screen === 'clock' && (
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
        )}

        {screen === 'tripDetail' && (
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
        )}

        {screen === 'tripDetail' && tripAction === 'pod' && (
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
        )}
        {loading && <ActivityIndicator color={palette.orange} style={styles.spinner} />}
      </ScrollView>
      </View>
      <IssueReportControl
        visible={Boolean(user && driver)}
        captureTarget={screenCaptureRef}
        page={screen}
      />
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
  icon,
  onPress,
  disabled,
  secondary = false,
  fill = false,
}: {
  label: string;
  icon?: IconName;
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
      {icon && <Ionicons name={icon} size={19} color={secondary ? palette.orange : '#FFFFFF'} />}
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.iconButton, disabled && styles.buttonDisabled]}
    >
      <Ionicons name={icon} size={22} color={palette.ink} />
    </Pressable>
  );
}

function FeatureTile({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.featureTile}>
      <View style={styles.featureIcon}>
        <Ionicons name={icon} size={25} color={palette.orange} />
      </View>
      <View style={styles.featureCopy}>
        <Text style={styles.featureTitle}>{title}</Text>
        <Text style={styles.featureSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={palette.muted} />
    </Pressable>
  );
}

function ActionTile({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.actionTile}>
      <Ionicons name={icon} size={23} color={palette.orange} />
      <Text style={styles.actionTileText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.page },
  content: { padding: 20, paddingTop: 56, paddingBottom: 42, gap: 16 },
  loginPage: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: palette.page,
    padding: 26,
    gap: 14,
  },
  loginLogo: { width: 220, height: 110, alignSelf: 'center', marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { flex: 1 },
  headerLogo: { width: 54, height: 50 },
  screenTitle: { color: palette.ink, fontSize: 21, fontWeight: '800', marginTop: 2 },
  eyebrow: { color: palette.orange, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  featureList: { gap: 12 },
  featureTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    padding: 16,
    minHeight: 88,
  },
  featureIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: palette.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureCopy: { flex: 1, gap: 4 },
  featureTitle: { color: palette.ink, fontSize: 16, fontWeight: '800' },
  featureSubtitle: { color: palette.muted, fontSize: 13 },
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 12,
    borderRadius: 14,
  },
  syncCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  queuedAction: { backgroundColor: '#FEE4E2', padding: 12, borderRadius: 12, gap: 8 },
  title: { color: palette.ink, fontSize: 27, fontWeight: '800', marginTop: 20 },
  subtitle: { color: palette.muted, fontSize: 15, marginBottom: 10 },
  sectionTitle: { color: palette.ink, fontSize: 18, fontWeight: '800', marginBottom: 4 },
  clockCard: {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  status: { color: palette.ink, fontSize: 22, fontWeight: '800', marginBottom: 2 },
  buttonRow: { flexDirection: 'row', gap: 10 },
  tripCard: {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 9,
  },
  tripHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tripNumber: { color: palette.ink, fontSize: 16, fontWeight: '800' },
  badge: { color: palette.orange, fontSize: 11, fontWeight: '800' },
  routeText: { color: palette.ink, fontSize: 15, fontWeight: '700', lineHeight: 22 },
  tripFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  muted: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  emptyState: {
    color: palette.muted,
    backgroundColor: palette.surface,
    borderRadius: 14,
    padding: 16,
    fontSize: 14,
  },
  formCard: {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  fieldLabel: { color: palette.ink, fontSize: 13, fontWeight: '700' },
  input: {
    color: palette.ink,
    backgroundColor: '#FFFFFF',
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  descriptionInput: { minHeight: 88, textAlignVertical: 'top' },
  button: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: palette.orange,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  buttonFill: { flex: 1 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryButton: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.orange },
  secondaryButtonText: { color: palette.orange },
  buttonDisabled: { opacity: 0.5 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderColor: palette.border, borderWidth: 1, borderRadius: 10, padding: 9 },
  choiceSelected: { borderColor: palette.orange, backgroundColor: palette.orangeSoft },
  choiceText: { color: palette.muted, fontSize: 11, fontWeight: '700' },
  choiceTextSelected: { color: palette.orange },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionTile: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 80,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: palette.orangeSoft,
    borderRadius: 14,
    padding: 10,
  },
  actionTileText: { color: palette.ink, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  podActions: { flexDirection: 'row', gap: 10 },
  preview: { width: '100%', height: 190, borderRadius: 12, marginTop: 4 },
  errorText: { color: palette.danger, lineHeight: 20 },
  errorBanner: {
    color: palette.danger,
    backgroundColor: '#FEE4E2',
    padding: 12,
    borderRadius: 10,
    overflow: 'hidden',
  },
  successBanner: {
    color: palette.success,
    backgroundColor: '#E8F7EE',
    padding: 12,
    borderRadius: 10,
    overflow: 'hidden',
  },
  spinner: { marginVertical: 8 },
  footer: { color: palette.muted, textAlign: 'center', marginTop: 12 },
});
