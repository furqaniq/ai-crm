export interface ActivityRecurrence {
  cadence: 'daily' | 'weekly';
  day?: number;
  time: string;
  timezone: string;
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function recurrenceLabel(recurrence: ActivityRecurrence): string {
  if (recurrence.cadence === 'daily') {
    return `Daily at ${recurrence.time} (${recurrence.timezone})`;
  }

  return `Weekly on ${WEEKDAYS[recurrence.day ?? 0]} at ${
    recurrence.time
  } (${recurrence.timezone})`;
}
