import {
  computeAvailability,
  hasConflict,
  TimeInterval,
} from '../src/availability/availability';

const WORKING_HOURS = {
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '17:00',
};

function mondayRange() {
  return {
    rangeStart: new Date('2026-11-02T00:00:00.000Z'),
    rangeEnd: new Date('2026-11-03T00:00:00.000Z'),
  };
}

function slotStarts(slots: { start: Date }[]): string[] {
  return slots.map((slot) => slot.start.toISOString());
}

function booking(
  start: string,
  end: string,
  status = 'scheduled',
): TimeInterval {
  return { start: new Date(start), end: new Date(end), status };
}

describe('availability engine', () => {
  it('generates 15-minute slots that fit the working day', () => {
    const slots = computeAvailability({
      ...mondayRange(),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [],
    });

    expect(slots).toHaveLength(31);
    expect(slots[0].start.toISOString()).toBe('2026-11-02T09:00:00.000Z');
    expect(slots[0].end.toISOString()).toBe('2026-11-02T09:30:00.000Z');
    expect(slots[30].start.toISOString()).toBe('2026-11-02T16:30:00.000Z');
    expect(slots[30].end.toISOString()).toBe('2026-11-02T17:00:00.000Z');
  });

  it('skips non-working days and respects the requested range', () => {
    const saturday = computeAvailability({
      rangeStart: new Date('2026-11-07T00:00:00.000Z'),
      rangeEnd: new Date('2026-11-08T00:00:00.000Z'),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [],
    });

    expect(saturday).toEqual([]);

    const clipped = computeAvailability({
      rangeStart: new Date('2026-11-02T10:00:00.000Z'),
      rangeEnd: new Date('2026-11-02T11:00:00.000Z'),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [],
    });

    expect(slotStarts(clipped)).toEqual([
      '2026-11-02T10:00:00.000Z',
      '2026-11-02T10:15:00.000Z',
      '2026-11-02T10:30:00.000Z',
    ]);
  });

  it('removes slots that overlap scheduled bookings', () => {
    const slots = computeAvailability({
      ...mondayRange(),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [booking('2026-11-02T10:00:00Z', '2026-11-02T10:30:00Z')],
    });
    const starts = slotStarts(slots);

    expect(starts).not.toContain('2026-11-02T10:00:00.000Z');
    expect(starts).not.toContain('2026-11-02T10:15:00.000Z');
    expect(starts).toContain('2026-11-02T09:30:00.000Z');
    expect(starts).toContain('2026-11-02T10:30:00.000Z');
  });

  it('handles partial overlaps and fully contained bookings', () => {
    const partial = computeAvailability({
      ...mondayRange(),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [booking('2026-11-02T10:10:00Z', '2026-11-02T10:40:00Z')],
    });
    const partialStarts = slotStarts(partial);

    expect(partialStarts).not.toContain('2026-11-02T09:45:00.000Z');
    expect(partialStarts).not.toContain('2026-11-02T10:00:00.000Z');
    expect(partialStarts).not.toContain('2026-11-02T10:15:00.000Z');
    expect(partialStarts).not.toContain('2026-11-02T10:30:00.000Z');
    expect(partialStarts).toContain('2026-11-02T10:45:00.000Z');

    const fullyBooked = computeAvailability({
      ...mondayRange(),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [
        booking('2026-11-02T09:00:00Z', '2026-11-02T12:00:00Z'),
        booking('2026-11-02T12:00:00Z', '2026-11-02T15:00:00Z'),
        booking('2026-11-02T15:00:00Z', '2026-11-02T17:00:00Z'),
      ],
    });

    expect(fullyBooked).toEqual([]);
  });

  it('ignores non-scheduled bookings and past slots', () => {
    const cancelled = computeAvailability({
      ...mondayRange(),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [
        booking(
          '2026-11-02T10:00:00Z',
          '2026-11-02T10:30:00Z',
          'cancelled',
        ),
        booking(
          '2026-11-02T11:00:00Z',
          '2026-11-02T11:30:00Z',
          'completed',
        ),
      ],
    });
    const cancelledStarts = slotStarts(cancelled);

    expect(cancelledStarts).toContain('2026-11-02T10:00:00.000Z');
    expect(cancelledStarts).toContain('2026-11-02T11:00:00.000Z');

    const afterNoon = computeAvailability({
      ...mondayRange(),
      durationMinutes: 30,
      workingHours: WORKING_HOURS,
      timezone: 'UTC',
      bookings: [],
      now: new Date('2026-11-02T12:00:00.000Z'),
    });

    expect(afterNoon[0].start.toISOString()).toBe(
      '2026-11-02T12:00:00.000Z',
    );
    expect(slotStarts(afterNoon)).not.toContain(
      '2026-11-02T11:45:00.000Z',
    );
  });

  it('uses half-open conflict boundaries', () => {
    const bookings = [
      booking('2026-11-02T10:00:00Z', '2026-11-02T10:30:00Z'),
      booking('2026-11-02T12:00:00Z', '2026-11-02T13:00:00Z'),
      booking(
        '2026-11-02T14:00:00Z',
        '2026-11-02T15:00:00Z',
        'cancelled',
      ),
    ];

    expect(
      hasConflict(
        new Date('2026-11-02T09:30:00Z'),
        new Date('2026-11-02T10:00:00Z'),
        bookings,
      ),
    ).toBe(false);
    expect(
      hasConflict(
        new Date('2026-11-02T10:30:00Z'),
        new Date('2026-11-02T11:00:00Z'),
        bookings,
      ),
    ).toBe(false);
    expect(
      hasConflict(
        new Date('2026-11-02T10:00:00Z'),
        new Date('2026-11-02T10:30:00Z'),
        bookings,
      ),
    ).toBe(true);
    expect(
      hasConflict(
        new Date('2026-11-02T10:15:00Z'),
        new Date('2026-11-02T10:45:00Z'),
        bookings,
      ),
    ).toBe(true);
    expect(
      hasConflict(
        new Date('2026-11-02T11:30:00Z'),
        new Date('2026-11-02T12:30:00Z'),
        bookings,
      ),
    ).toBe(true);
    expect(
      hasConflict(
        new Date('2026-11-02T14:00:00Z'),
        new Date('2026-11-02T14:30:00Z'),
        bookings,
      ),
    ).toBe(false);
  });
});
