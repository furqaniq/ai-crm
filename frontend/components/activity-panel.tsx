'use client';

import { FormEvent, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { recurrenceLabel, ActivityRecurrence } from '@/lib/recurrence';
import { formatDateTime, responseError } from '@/lib/ui';
import { EmptyState, InlineError, LoadingState } from '@/components/states';

interface Activity {
  id: string;
  type: string;
  subject: string;
  notes: string | null;
  due_at: string | null;
  completed_at: string | null;
  recurrence: ActivityRecurrence | null;
  owner_id: string | null;
  related_type: string;
  related_id: string;
  owner: { id: string; name: string } | null;
}

interface ActivityPanelProps {
  relatedType: 'lead' | 'opportunity';
  relatedId: string;
}

const TYPE_LABELS: Record<string, string> = {
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
  task: 'Task',
};

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'completed', label: 'Completed' },
];

export function ActivityPanel({ relatedType, relatedId }: ActivityPanelProps) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [reloadKey, setReloadKey] = useState(0);

  const [type, setType] = useState('task');
  const [subject, setSubject] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      related_type: relatedType,
      related_id: relatedId,
      filter,
      limit: '50',
    });

    setLoading(true);

    apiFetch(`/activities?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        if (!cancelled) {
          setActivities(data.items as Activity[]);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : 'Unable to load activities',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [relatedType, relatedId, filter, reloadKey]);

  async function createActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch('/activities', {
      method: 'POST',
      body: JSON.stringify({
        type,
        subject,
        notes: notes || null,
        due_at: dueAt || null,
        related_type: relatedType,
        related_id: relatedId,
      }),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    setType('task');
    setSubject('');
    setDueAt('');
    setNotes('');
    setNotice('Activity added.');
    setReloadKey((current) => current + 1);
    setBusy(false);
  }

  async function completeActivity(activity: Activity) {
    setCompleting(activity.id);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/activities/${activity.id}/complete`, {
      method: 'POST',
    });

    if (!response.ok) {
      setError(await responseError(response));
      setCompleting(null);
      return;
    }

    const data = await response.json();
    const next = data.next_activity as Activity | null;

    setNotice(
      next?.due_at
        ? `Activity completed. Next occurrence due ${formatDateTime(next.due_at)}.`
        : 'Activity completed.',
    );
    setReloadKey((current) => current + 1);
    setCompleting(null);
  }

  function isOverdue(activity: Activity): boolean {
    return Boolean(
      !activity.completed_at &&
        activity.due_at &&
        new Date(activity.due_at).getTime() < Date.now(),
    );
  }

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>Activity timeline</h2>
        <div className="sec-tools">
          <label className="sr-only" htmlFor={`${relatedType}-activity-filter`}>
            Filter activities
          </label>
          <select
            id={`${relatedType}-activity-filter`}
            className="select"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            {FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {notice && (
        <p className="notice notice--ok" role="status" aria-live="polite">
          {notice}
        </p>
      )}
      {error && (
        <InlineError
          message={error}
          onRetry={() => {
            setError(null);
            setReloadKey((current) => current + 1);
          }}
        />
      )}

      <form className="activity-form" onSubmit={createActivity}>
        <div className="form-row">
          <div className="field">
            <label htmlFor={`${relatedType}-activity-type`}>Type</label>
            <select
              id={`${relatedType}-activity-type`}
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="task">Task</option>
              <option value="call">Call</option>
              <option value="email">Email</option>
              <option value="meeting">Meeting</option>
            </select>
          </div>
          <div className="field activity-subject">
            <label htmlFor={`${relatedType}-activity-subject`}>Subject</label>
            <input
              id={`${relatedType}-activity-subject`}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Follow up about the proposal"
              required
            />
          </div>
          <div className="field">
            <label htmlFor={`${relatedType}-activity-due`}>Due</label>
            <input
              id={`${relatedType}-activity-due`}
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${relatedType}-activity-notes`}>Notes</label>
          <textarea
            id={`${relatedType}-activity-notes`}
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Optional context"
          />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn--sm" disabled={busy}>
            {busy ? 'Adding…' : 'Add activity'}
          </button>
        </div>
      </form>

      {loading ? (
        <LoadingState label="Loading activities" variant="list" rows={3} />
      ) : activities.length === 0 ? (
        <EmptyState
          title={
            filter === 'all'
              ? 'No activities yet.'
              : `No ${FILTERS.find((option) => option.value === filter)?.label.toLowerCase()} activities.`
          }
          hint={
            filter === 'all'
              ? 'Add a task, call, email, or meeting to keep the record moving.'
              : 'Try another filter or add a new activity above.'
          }
          action={
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                document.getElementById(`${relatedType}-activity-subject`)?.focus()
              }
            >
              Add activity
            </button>
          }
        />
      ) : (
        <ul className="activity-list">
          {activities.map((activity) => {
            const completed = Boolean(activity.completed_at);
            const overdue = isOverdue(activity);

            return (
              <li
                key={activity.id}
                className={`activity-item${completed ? ' activity-item--done' : ''}${
                  overdue ? ' activity-item--overdue' : ''
                }`}
              >
                <div className="activity-type">
                  {TYPE_LABELS[activity.type] ?? activity.type}
                </div>
                <div className="activity-main">
                  <div className="activity-head">
                    <strong>{activity.subject}</strong>
                    <span className={overdue ? 'activity-when activity-when--overdue' : 'activity-when'}>
                      {completed
                        ? `Completed ${formatDateTime(activity.completed_at!)}`
                        : activity.due_at
                          ? `Due ${formatDateTime(activity.due_at)}`
                          : 'No due date'}
                    </span>
                  </div>
                  {activity.notes && (
                    <p className="activity-notes">{activity.notes}</p>
                  )}
                  <div className="activity-meta">
                    {activity.recurrence && (
                      <span className="activity-repeat">
                        {recurrenceLabel(activity.recurrence)}
                      </span>
                    )}
                    {overdue && !completed && (
                      <span className="activity-flag">Overdue</span>
                    )}
                    {activity.owner && (
                      <span className="activity-owner">{activity.owner.name}</span>
                    )}
                    {!completed && (
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        disabled={completing === activity.id}
                        onClick={() => void completeActivity(activity)}
                      >
                        {completing === activity.id
                          ? 'Completing…'
                          : 'Mark complete'}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
