'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import {
  addDaysToDateKey,
  formatCalendarDate,
  responseError,
  startOfWeekDateKey,
  wallTimeToUtc,
  zonedDateKey,
  zonedMinutes,
  zonedTimeInput,
  zonedTimeLabel,
} from '@/lib/ui';
import { ErrorState, LoadingState } from '@/components/states';

interface OrgSettings {
  timezone: string;
  working_hours: { days: number[]; start: string; end: string };
}

interface MeetingType {
  type: string;
  label: string;
  duration: number;
}

interface BookingLead {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  score: number | null;
}

interface BookingOpportunity {
  id: string;
  title: string;
  status: string;
  stage_name: string;
}

interface Booking {
  id: string;
  owner_id: string;
  meeting_type: string;
  duration: number;
  start_at: string;
  end_at: string;
  status: string;
  source: string;
  lead_id: string | null;
  opportunity_id: string | null;
  prospect_name: string | null;
  prospect_email: string | null;
  owner: { id: string; name: string } | null;
  lead: BookingLead | null;
  opportunity: BookingOpportunity | null;
}

interface Reminder extends Booking {
  reminder: '1h' | '24h';
}

interface LeadOption {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
}

interface OpportunityOption {
  id: string;
  title: string;
}

interface AvailabilitySlot {
  start_at: string;
  end_at: string;
}

interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

const DAY_START = 9 * 60;
const DAY_END = 17 * 60;
const HOUR_HEIGHT = 84;
const DAY_HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

export default function BookingsPage() {
  const [timezone, setTimezone] = useState('UTC');
  const [types, setTypes] = useState<MeetingType[]>([]);
  const [leads, setLeads] = useState<LeadOption[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityOption[]>([]);
  const [view, setView] = useState<'week' | 'day'>('week');
  const [cursor, setCursor] = useState(() =>
    zonedDateKey(new Date(), 'UTC'),
  );
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [selected, setSelected] = useState<Booking | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [meetingType, setMeetingType] = useState('discovery');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [leadId, setLeadId] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotLoading, setSlotLoading] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [publicToken, setPublicToken] = useState('');
  const [origin, setOrigin] = useState('');

  const weekStart = startOfWeekDateKey(cursor);
  const keys = useMemo(
    () =>
      view === 'week'
        ? Array.from({ length: 7 }, (_, index) =>
            addDaysToDateKey(weekStart, index),
          )
        : [cursor],
    [view, weekStart, cursor],
  );

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      apiFetch('/settings'),
      apiFetch('/bookings/types'),
      apiFetch('/leads?limit=100'),
      apiFetch('/opportunities?limit=100'),
      apiFetch('/bookings/public-link'),
    ]).then(async ([
      settingsResponse,
      typeResponse,
      leadResponse,
      oppResponse,
      linkResponse,
    ]) => {
      if (cancelled) return;

      if (settingsResponse.ok) {
        const data = await settingsResponse.json();
        setTimezone((data.settings as OrgSettings).timezone);
      }

      if (typeResponse.ok) {
        const data = await typeResponse.json();
        setTypes(data.items as MeetingType[]);
      }

      if (leadResponse.ok) {
        const data = await leadResponse.json();
        setLeads(data.items as LeadOption[]);
      }

      if (oppResponse.ok) {
        const data = await oppResponse.json();
        setOpportunities(data.items as OpportunityOption[]);
      }

      if (linkResponse.ok) {
        const data = await linkResponse.json();
        setPublicToken(data.token as string);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const from = wallTimeToUtc(keys[0], '00:00', timezone);
    const to = wallTimeToUtc(
      addDaysToDateKey(keys[keys.length - 1], 1),
      '00:00',
      timezone,
    );
    const params = new URLSearchParams({
      from,
      to,
      limit: '100',
    });

    setLoading(true);

    Promise.all([
      apiFetch(`/bookings?${params.toString()}`, {
        signal: controller.signal,
      }),
      apiFetch('/bookings/reminders', { signal: controller.signal }),
    ])
      .then(async ([bookingResponse, reminderResponse]) => {
        if (!bookingResponse.ok) {
          throw new Error(await responseError(bookingResponse));
        }

        const bookingData = await bookingResponse.json();
        const reminderData = reminderResponse.ok
          ? await reminderResponse.json()
          : { items: [] };

        setBookings(bookingData.items as Booking[]);
        setReminders(reminderData.items as Reminder[]);
        setLoadError(null);
      })
      .catch((caught: unknown) => {
        if ((caught as Error)?.name !== 'AbortError') {
          setLoadError(
            caught instanceof Error ? caught.message : 'Unable to load bookings',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [keys, timezone, reloadKey]);

  const formEditable = !selected || selected.status === 'scheduled';

  useEffect(() => {
    if (!formOpen || !date || !formEditable) {
      setSlots([]);
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      meeting_type: meetingType,
      from: date,
      to: date,
    });

    setSlotLoading(true);
    setSlotError(null);

    apiFetch(`/bookings/availability?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        setSlots(data.slots as AvailabilitySlot[]);
      })
      .catch((caught: unknown) => {
        if ((caught as Error)?.name !== 'AbortError') {
          setSlots([]);
          setSlotError(
            caught instanceof Error
              ? caught.message
              : 'Unable to check availability.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSlotLoading(false);
        }
      });

    return () => controller.abort();
  }, [formOpen, date, meetingType, formEditable, reloadKey]);

  const bookingsByDay = useMemo(() => {
    const groups = new Map<string, Booking[]>();
    for (const key of keys) {
      groups.set(key, []);
    }
    for (const booking of bookings) {
      const key = zonedDateKey(booking.start_at, timezone);
      const group = groups.get(key);
      if (group) {
        group.push(booking);
      }
    }
    for (const group of groups.values()) {
      group.sort(
        (a, b) =>
          new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
      );
    }
    return groups;
  }, [bookings, keys, timezone]);

  const todayKey = zonedDateKey(new Date(), timezone);
  const nowMinutes = zonedMinutes(new Date(), timezone);
  const rangeLabel =
    view === 'week'
      ? `${formatCalendarDate(keys[0], timezone)} – ${formatCalendarDate(
          keys[keys.length - 1],
          timezone,
          { month: 'short', day: 'numeric', year: 'numeric' },
        )}`
      : formatCalendarDate(cursor, timezone, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        });

  function openNew() {
    const key =
      view === 'day' ? cursor : zonedDateKey(new Date(), timezone);
    setSelected(null);
    setMeetingType('discovery');
    setDate(key);
    setTime('09:00');
    setLeadId('');
    setOpportunityId('');
    setFormOpen(true);
    setNotice(null);
  }

  function openBooking(booking: Booking) {
    setSelected(booking);
    applyBooking(booking);
    setFormOpen(true);
    setNotice(null);
  }

  function applyBooking(booking: Booking) {
    setMeetingType(booking.meeting_type);
    setDate(zonedDateKey(booking.start_at, timezone));
    setTime(zonedTimeInput(booking.start_at, timezone));
    setLeadId(booking.lead_id ?? '');
    setOpportunityId(booking.opportunity_id ?? '');
  }

  function closeForm() {
    setFormOpen(false);
    setSelected(null);
  }

  function move(direction: number) {
    const step = view === 'week' ? 7 : 1;
    setCursor((current) => addDaysToDateKey(current, direction * step));
  }

  function switchView(next: 'week' | 'day') {
    setView(next);
    if (next === 'day' && selected) {
      setCursor(zonedDateKey(selected.start_at, timezone));
    }
  }

  async function saveBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!date || !time) {
      setNotice({ kind: 'error', text: 'Choose a date and start time.' });
      return;
    }

    const editing = Boolean(selected);
    setBusy('save');
    setNotice(null);

    const response = await apiFetch(
      editing ? `/bookings/${selected!.id}` : '/bookings',
      {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          meeting_type: meetingType,
          start_at: wallTimeToUtc(date, time, timezone),
          lead_id: leadId || null,
          opportunity_id: opportunityId || null,
        }),
      },
    );

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    const booking = data.booking as Booking;
    setSelected(booking);
    applyBooking(booking);
    setNotice({
      kind: 'ok',
      text: editing ? 'Booking updated.' : 'Booking created.',
    });
    setReloadKey((current) => current + 1);
    setBusy(null);
  }

  async function changeStatus(action: 'complete' | 'cancel' | 'no-show') {
    if (!selected) return;

    setBusy(action);
    setNotice(null);

    const response = await apiFetch(`/bookings/${selected.id}/${action}`, {
      method: 'POST',
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await responseError(response) });
      setBusy(null);
      return;
    }

    const data = await response.json();
    setSelected(data.booking as Booking);
    setNotice({
      kind: 'ok',
      text:
        action === 'complete'
          ? 'Booking completed.'
          : action === 'cancel'
            ? 'Booking cancelled.'
            : 'Booking marked no-show.',
    });
    setReloadKey((current) => current + 1);
    setBusy(null);
  }

  const typeLabel = (value: string) =>
    types.find((entry) => entry.type === value)?.label ??
    value.replace('_', ' ');
  const duration = (value: string) =>
    types.find((entry) => entry.type === value)?.duration ?? 0;
  const publicLink =
    publicToken && origin ? `${origin}/book/${publicToken}` : '';

  async function copyPublicLink() {
    if (!publicLink) return;

    try {
      await navigator.clipboard.writeText(publicLink);
      setNotice({ kind: 'ok', text: 'Public booking link copied.' });
    } catch {
      setNotice({
        kind: 'error',
        text: 'Unable to copy automatically. Select the link to copy it.',
      });
    }
  }

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>Bookings</h2>
        <div className="sec-tools">
          <select
            className="select"
            aria-label="Calendar view"
            value={view}
            onChange={(event) =>
              switchView(event.target.value as 'week' | 'day')
            }
          >
            <option value="week">Week</option>
            <option value="day">Day</option>
          </select>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            aria-label="Previous period"
            onClick={() => move(-1)}
          >
            ←
          </button>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => setCursor(zonedDateKey(new Date(), timezone))}
          >
            Today
          </button>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            aria-label="Next period"
            onClick={() => move(1)}
          >
            →
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={openNew}
          >
            New booking
          </button>
        </div>
      </div>

      <div className="booking-range">
        <strong>{rangeLabel}</strong>
        <span>{timezone}</span>
      </div>

      {notice && (
        <p
          className={`notice notice--${notice.kind}`}
          role="status"
          aria-live="polite"
        >
          {notice.text}
        </p>
      )}

      <div className="booking-reminders">
        <div className="booking-reminders-head">
          <span className="meta-label">Upcoming reminders</span>
          <span className="booking-count">
            {reminders.length === 0
              ? 'Nothing in the next 24 hours'
              : `${reminders.length} upcoming`}
          </span>
        </div>
        {reminders.length > 0 && (
          <ul className="booking-reminder-list">
            {reminders.map((reminder) => (
              <li key={reminder.id}>
                <span className={`reminder-tag reminder-tag--${reminder.reminder}`}>
                  {reminder.reminder}
                </span>
                <button
                  type="button"
                  className="booking-reminder-item"
                  onClick={() => openBooking(reminder)}
                >
                  <strong>{typeLabel(reminder.meeting_type)}</strong>
                  <span>
                    {zonedTimeLabel(reminder.start_at, timezone)}
                    {reminder.lead
                      ? ` · ${reminder.lead.first_name} ${reminder.lead.last_name}`
                      : reminder.opportunity
                        ? ` · ${reminder.opportunity.title}`
                        : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="booking-layout">
        <div className="booking-main">
          {loading ? (
            <LoadingState label="Loading bookings" variant="calendar" />
          ) : loadError ? (
            <ErrorState
              title="We could not load bookings."
              message={loadError}
              onRetry={() => setReloadKey((current) => current + 1)}
            />
          ) : view === 'week' ? (
            <div className="week-calendar">
              {keys.map((key) => {
                const items = bookingsByDay.get(key) ?? [];
                return (
                  <div
                    key={key}
                    className={`week-day${key === todayKey ? ' week-day--today' : ''}`}
                  >
                    <div className="week-day-head">
                      <span>
                        {formatCalendarDate(key, timezone, {
                          weekday: 'short',
                        })}
                      </span>
                      <strong>
                        {formatCalendarDate(key, timezone, { day: 'numeric' })}
                      </strong>
                    </div>
                    <div className="week-day-events">
                      {items.length === 0 ? (
                        <span className="week-empty">—</span>
                      ) : (
                        items.map((booking) => (
                          <button
                            key={booking.id}
                            type="button"
                            className={`week-event week-event--${booking.status}`}
                            onClick={() => openBooking(booking)}
                          >
                            <span className="week-event-time">
                              {zonedTimeLabel(booking.start_at, timezone)}
                            </span>
                            <strong>{typeLabel(booking.meeting_type)}</strong>
                            <span className="week-event-who">
                              {booking.lead
                                ? `${booking.lead.first_name} ${booking.lead.last_name}`
                                : booking.opportunity
                                  ? booking.opportunity.title
                                  : booking.prospect_name ?? 'No linked record'}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="timeline">
              <div className="tl-labels">
                {DAY_HOURS.map((hour) => (
                  <span key={hour} className="mono">
                    {String(hour).padStart(2, '0')}:00
                  </span>
                ))}
              </div>
              <div className="tl-track booking-day-track">
                {(bookingsByDay.get(cursor) ?? []).map((booking) => {
                  const start = zonedMinutes(booking.start_at, timezone);
                  const visibleStart = Math.max(start, DAY_START);
                  const visibleEnd = Math.min(
                    start + booking.duration,
                    DAY_END,
                  );

                  if (visibleEnd <= DAY_START || visibleStart >= DAY_END) {
                    return null;
                  }

                  const top =
                    ((visibleStart - DAY_START) / 60) * HOUR_HEIGHT;
                  const height = Math.max(
                    28,
                    ((visibleEnd - visibleStart) / 60) * HOUR_HEIGHT,
                  );

                  return (
                    <button
                      key={booking.id}
                      type="button"
                      className={`tl-event tl-event--${booking.status}`}
                      style={{ top, height }}
                      onClick={() => openBooking(booking)}
                    >
                      <span className="tl-title">
                        {typeLabel(booking.meeting_type)}
                      </span>
                      <span className="tl-who">
                        {zonedTimeLabel(booking.start_at, timezone)}
                        {booking.lead
                          ? ` · ${booking.lead.first_name} ${booking.lead.last_name}`
                          : booking.opportunity
                            ? ` · ${booking.opportunity.title}`
                            : ''}
                      </span>
                    </button>
                  );
                })}
                {cursor === todayKey &&
                  nowMinutes >= DAY_START &&
                  nowMinutes <= DAY_END && (
                    <div
                      className="tl-now"
                      style={{
                        top: ((nowMinutes - DAY_START) / 60) * HOUR_HEIGHT,
                      }}
                    >
                      <span>
                        {zonedTimeLabel(new Date(), timezone)}
                      </span>
                    </div>
                  )}
              </div>
            </div>
          )}
        </div>

        <aside className="booking-side">
          {formOpen ? (
            <div className="booking-editor">
              <div className="sec-head booking-editor-head">
                <h2>{selected ? 'Booking' : 'New booking'}</h2>
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  onClick={closeForm}
                >
                  Close
                </button>
              </div>

              {selected && (
                <div className="booking-status-line">
                  <span className={`status status--${selected.status}`}>
                    {selected.status.replace('_', ' ')}
                  </span>
                  <span className="booking-count">
                    {selected.source === 'public'
                      ? selected.prospect_name ?? 'Public booking'
                      : selected.owner?.name ?? 'Owner'}
                  </span>
                </div>
              )}

              {(!selected || selected.status === 'scheduled') ? (
                <form className="settings-form booking-form" onSubmit={saveBooking}>
                  <div className="field">
                    <label htmlFor="booking-type">Meeting type</label>
                    <select
                      id="booking-type"
                      value={meetingType}
                      onChange={(event) => setMeetingType(event.target.value)}
                    >
                      {types.map((entry) => (
                        <option key={entry.type} value={entry.type}>
                          {entry.label} · {entry.duration} min
                        </option>
                      ))}
                    </select>
                    <span className="field-note">
                      {duration(meetingType)} minutes
                    </span>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="booking-date">Date</label>
                      <input
                        id="booking-date"
                        type="date"
                        value={date}
                        onChange={(event) => setDate(event.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="booking-time">Start time</label>
                      <input
                        id="booking-time"
                        type="time"
                        step={900}
                        value={time}
                        onChange={(event) => setTime(event.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="field">
                    <span className="meta-label">Available start times</span>
                    {slotLoading ? (
                      <span className="field-note">Checking availability…</span>
                    ) : slotError ? (
                      <span className="field-note field-note--error">
                        {slotError}{' '}
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => setReloadKey((current) => current + 1)}
                        >
                          Retry
                        </button>
                      </span>
                    ) : slots.length === 0 ? (
                      <span className="field-note">
                        No open slots for this day and meeting type.
                      </span>
                    ) : (
                      <div className="slot-grid" role="group" aria-label="Available start times">
                        {slots.map((slot) => {
                          const value = zonedTimeInput(slot.start_at, timezone);
                          return (
                            <button
                              key={slot.start_at}
                              type="button"
                              className={`slot-chip${time === value ? ' slot-chip--active' : ''}`}
                              onClick={() => setTime(value)}
                            >
                              {value}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <span className="field-note">
                      From working hours and existing bookings.
                    </span>
                  </div>

                  <div className="field">
                    <label htmlFor="booking-lead">Lead</label>
                    <select
                      id="booking-lead"
                      value={leadId}
                      onChange={(event) => setLeadId(event.target.value)}
                    >
                      <option value="">No lead</option>
                      {leads.map((lead) => (
                        <option key={lead.id} value={lead.id}>
                          {lead.first_name} {lead.last_name}
                          {lead.company ? ` · ${lead.company}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="booking-opportunity">Opportunity</label>
                    <select
                      id="booking-opportunity"
                      value={opportunityId}
                      onChange={(event) => setOpportunityId(event.target.value)}
                    >
                      <option value="">No opportunity</option>
                      {opportunities.map((opportunity) => (
                        <option key={opportunity.id} value={opportunity.id}>
                          {opportunity.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-actions">
                    <button
                      type="submit"
                      className="btn btn--sm"
                      disabled={busy !== null}
                    >
                      {busy === 'save'
                        ? 'Saving…'
                        : selected
                          ? 'Save changes'
                          : 'Create booking'}
                    </button>
                  </div>
                </form>
              ) : (
                <p className="booking-locked">
                  This booking is {selected.status.replace('_', ' ')} and can no
                  longer be edited.
                </p>
              )}

              {selected?.status === 'scheduled' && (
                <div className="booking-actions">
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={busy !== null}
                    onClick={() => void changeStatus('complete')}
                  >
                    Complete
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--ghost"
                    disabled={busy !== null}
                    onClick={() => void changeStatus('no-show')}
                  >
                    No-show
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--danger"
                    disabled={busy !== null}
                    onClick={() => void changeStatus('cancel')}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="booking-editor">
              <div className="sec-head booking-editor-head">
                <h2>Meeting types</h2>
                <span className="sec-note">Default durations</span>
              </div>
              <div className="booking-types">
                {types.map((entry) => (
                  <div key={entry.type} className="type-row">
                    <span>{entry.label}</span>
                    <span className="type-dur mono">{entry.duration} min</span>
                  </div>
                ))}
              </div>
              <div className="public-link-box">
                <span className="meta-label">Shareable booking link</span>
                {publicLink ? (
                  <>
                    <div className="public-link-row">
                      <input
                        readOnly
                        value={publicLink}
                        aria-label="Public booking link"
                        onFocus={(event) => event.target.select()}
                      />
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => void copyPublicLink()}
                      >
                        Copy
                      </button>
                    </div>
                    <Link
                      href={`/book/${publicToken}`}
                      target="_blank"
                      rel="noreferrer"
                      className="sec-link"
                    >
                      Open public page
                    </Link>
                  </>
                ) : (
                  <span className="field-note">Loading link…</span>
                )}
              </div>
              <p className="booking-hint">
                Select a booking to edit or complete it, or create a new one.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
