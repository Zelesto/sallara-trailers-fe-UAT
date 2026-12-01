import type { LeaveBalance, LeaveType, Trip } from './api';

const completedStatuses = new Set([
  'CANCELLED',
  'CANCELED',
  'CLOSED',
  'COMPLETE',
  'COMPLETED',
  'DELIVERED',
  'FINISHED',
]);

export function partitionTrips(trips: Trip[]) {
  return trips.reduce<{ openTrips: Trip[]; completedTrips: Trip[] }>((groups, trip) => {
    const status = String(trip.status ?? '').toUpperCase();
    if (completedStatuses.has(status)) groups.completedTrips.push(trip);
    else groups.openTrips.push(trip);
    return groups;
  }, { openTrips: [], completedTrips: [] });
}

export function leaveTypesWithAvailableBalance(
  leaveTypes: LeaveType[],
  balances: LeaveBalance[],
) {
  return leaveTypes.filter((type) => balances.some(
    (balance) => balance.leaveTypeId === type.id && (balance.remainingDays ?? 0) > 0,
  ));
}

export function tripDate(trip: Trip) {
  return trip.actualStartDate ?? trip.plannedStartDate ?? trip.createdAt;
}

export function formatTripDate(value?: string) {
  if (!value) return 'Date to be confirmed';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.split('T')[0];
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
