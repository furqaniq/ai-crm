'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import {
  addDaysToDateKey,
  formatCalendarDate,
  responseError,
  zonedDateKey,
  zonedTimeLabel,
} from '@/lib/ui';

interface PublicConfig {
  owner: { name: string };
  org_name: string;
  timezone: string;
  working_hours: { days: number[]; start: string; end: string };
  meeting_types: { type: string; label: string; duration: number }[];
}

interface Slot {
  start_at: string;
  end_at: string;
}

interface Confirmation {
  booking: {
    id: string;
    meeting_type: string;
    duration: number;
    start_at: string;
    end_at: string;
    status: string;
    source: string;
    owner: { name: string };
    prospect_name: string;
    prospect_email: string;
  };
}

export default function PublicBookingPage() {
  const params = useParams();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;

  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [meetingType, setMeetingType] = useState('discovery');
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotLoading, setSlotLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation['booking'] | null>(
    null,
  );

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    apiFetch(`/public/bookings/${token}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        if (cancelled) return;
        const next = data as PublicConfig;
        setConfig(next);
        setMeetingType(next.meeting_types[0]?.type ?? 'discovery');
        setDate(nextWorkingDate(next.timezone, next.working_hours.days));
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : 'Unable to load this booking link',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !config || !date) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      meeting_type: meetingType,
      from: date,
      to: date,
    });

    setSlotLoading(true);
    setSelectedSlot(null);

    apiFetch(`/public/bookings/${token}/availability?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        setSlots(data.slots as Slot[]);
      })
      .catch((caught: unknown) => {
        if ((caught as Error)?.name !== 'AbortError') {
          setSlots([]);
          setError(
            caught instanceof Error
              ? `${caught.message} Try another date or refresh the page.`
              : 'We could not check availability. Try another date.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSlotLoading(false);
      });

    return () => controller.abort();
  }, [token, config, meetingType, date]);

  const selectedType = useMemo(
    () => config?.meeting_types.find((entry) => entry.type === meetingType),
    [config, meetingType],
  );

  const today = config ? zonedDateKey(new Date(), config.timezone) : '';

  function chooseSlot(slot: Slot) {
    setSelectedSlot(slot);
    setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token || !selectedSlot) {
      setError('Choose an available time first.');
      return;
    }

    setBusy(true);
    setError(null);

    const response = await apiFetch(`/public/bookings/${token}`, {
      method: 'POST',
      body: JSON.stringify({
        meeting_type: meetingType,
        start_at: selectedSlot.start_at,
        prospect_name: name,
        prospect_email: email,
      }),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      setSelectedSlot(null);
      setSlots((current) =>
        current.filter(
          (slot) => slot.start_at !== selectedSlot.start_at,
        ),
      );
      return;
    }

    const data = (await response.json()) as Confirmation;
    setConfirmation(data.booking);
    setBusy(false);
  }

  function bookAnother() {
    setConfirmation(null);
    setName('');
    setEmail('');
    setSelectedSlot(null);
    setSlots([]);
    if (config) {
      setDate(nextWorkingDate(config.timezone, config.working_hours.days));
    }
  }

  if (loading) {
    return (
      <main className="capture">
        <div className="capture-panel book-panel">
          <div className="empty" style={{ margin: 0 }}>
            Loading booking link…
          </div>
        </div>
      </main>
    );
  }

  if (!config || !token) {
    return (
      <main className="capture">
        <div className="capture-panel book-panel">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">Relay</span>
          </div>
          <h1 className="capture-title">This link is not available.</h1>
          <p className="capture-sub">
            {error ?? 'Ask the person who shared it for a new booking link.'}
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </div>
        </div>
      </main>
    );
  }

  const dateLabel = confirmation
    ? formatCalendarDate(
        zonedDateKey(confirmation.start_at, config.timezone),
        config.timezone,
        { weekday: 'long', month: 'long', day: 'numeric' },
      )
    : '';

  return (
    <main className="capture">
      <div className="capture-panel book-panel">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">{config.org_name}</span>
        </div>

        {confirmation ? (
          <div className="capture-success" role="status">
            <span className="book-eyebrow">Confirmed</span>
            <h1 className="capture-title">You’re booked.</h1>
            <p className="capture-sub">
              {selectedType?.label ?? 'Meeting'} with {confirmation.owner.name}
            </p>
            <dl className="book-summary">
              <div>
                <dt className="meta-label">Date</dt>
                <dd>{dateLabel}</dd>
              </div>
              <div>
                <dt className="meta-label">Time</dt>
                <dd>{zonedTimeLabel(confirmation.start_at, config.timezone)}</dd>
              </div>
              <div>
                <dt className="meta-label">Duration</dt>
                <dd>{confirmation.duration} minutes</dd>
              </div>
              <div>
                <dt className="meta-label">Timezone</dt>
                <dd>{config.timezone}</dd>
              </div>
            </dl>
            <p className="capture-sub">
              The meeting is now on {confirmation.owner.name}’s calendar.
            </p>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={bookAnother}
            >
              Book another time
            </button>
          </div>
        ) : (
          <>
            <span className="book-eyebrow">Public booking</span>
            <h1 className="capture-title">Book time with {config.owner.name}.</h1>
            <p className="capture-sub">
              Pick a meeting type, choose an open slot, and share your details.
              Times are shown in {config.timezone}.
            </p>

            <form className="capture-form" onSubmit={submit}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="public-type">Meeting type</label>
                  <select
                    id="public-type"
                    value={meetingType}
                    onChange={(event) => setMeetingType(event.target.value)}
                  >
                    {config.meeting_types.map((entry) => (
                      <option key={entry.type} value={entry.type}>
                        {entry.label} · {entry.duration} min
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="public-date">Date</label>
                  <input
                    id="public-date"
                    type="date"
                    min={today}
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <span className="meta-label">Available times</span>
                {slotLoading ? (
                  <span className="field-note">Checking availability…</span>
                ) : slots.length === 0 ? (
                  <span className="field-note">
                    No open slots on this date. Try another day.
                  </span>
                ) : (
                  <div
                    className="slot-grid book-slot-grid"
                    role="group"
                    aria-label="Available times"
                  >
                    {slots.map((slot) => (
                      <button
                        key={slot.start_at}
                        type="button"
                        className={`slot-chip${
                          selectedSlot?.start_at === slot.start_at
                            ? ' slot-chip--active'
                            : ''
                        }`}
                        onClick={() => chooseSlot(slot)}
                      >
                        {zonedTimeLabel(slot.start_at, config.timezone)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="public-name">Your name</label>
                  <input
                    id="public-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="public-email">Email</label>
                  <input
                    id="public-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
              </div>

              {error && (
                <p className="notice notice--error" role="status">
                  {error}
                </p>
              )}

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn"
                  disabled={busy || !selectedSlot}
                >
                  {busy ? 'Booking…' : 'Confirm booking'}
                </button>
                {selectedSlot && (
                  <span className="field-note">
                    {zonedTimeLabel(selectedSlot.start_at, config.timezone)} ·{' '}
                    {selectedType?.duration ?? 0} min
                  </span>
                )}
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  );
}

function nextWorkingDate(timezone: string, days: number[]): string {
  let key = zonedDateKey(new Date(), timezone);

  for (let attempt = 0; attempt < 14; attempt += 1) {
    key = addDaysToDateKey(key, 1);
    const weekday = isoWeekday(key);
    if (days.includes(weekday)) {
      return key;
    }
  }

  return key;
}

function isoWeekday(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}
