import { describe, expect, it } from 'vitest';
import { leaveTypesWithAvailableBalance, partitionTrips } from './driverPresentation';
import type { LeaveBalance, LeaveType, Trip } from './api';

describe('driver screen presentation', () => {
  it('keeps completed trips separate from open and active trips', () => {
    const trips: Trip[] = [
      { id: 1, status: 'COMPLETED' },
      { id: 2, status: 'IN_PROGRESS' },
      { id: 3, status: 'ASSIGNED' },
    ];

    expect(partitionTrips(trips)).toEqual({
      openTrips: [trips[1], trips[2]],
      completedTrips: [trips[0]],
    });
  });

  it('offers only leave types with a positive remaining balance', () => {
    const types: LeaveType[] = [
      { id: 1, name: 'Annual', code: 'ANNUAL' },
      { id: 2, name: 'Sick', code: 'SICK' },
      { id: 3, name: 'Unpaid', code: 'UNPAID' },
    ];
    const balances: LeaveBalance[] = [
      { leaveTypeId: 1, leaveType: 'Annual', year: 2026, remainingDays: 2 },
      { leaveTypeId: 2, leaveType: 'Sick', year: 2026, remainingDays: 0 },
    ];

    expect(leaveTypesWithAvailableBalance(types, balances)).toEqual([types[0]]);
  });
});
