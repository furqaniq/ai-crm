'use client';

import { FormEvent, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { formatDateTime, responseError } from '@/lib/ui';
import { EmptyState, InlineError, LoadingState } from '@/components/states';

interface Note {
  id: string;
  body: string;
  related_type: 'lead' | 'opportunity';
  related_id: string;
  created_at: string;
  author: { id: string; name: string; email: string } | null;
}

interface RecordNotesProps {
  relatedType: 'lead' | 'opportunity';
  relatedId: string;
}

export function RecordNotes({ relatedType, relatedId }: RecordNotesProps) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      related_type: relatedType,
      related_id: relatedId,
      limit: '50',
    });

    setLoading(true);
    apiFetch(`/notes?${params.toString()}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        if (!cancelled) {
          setNotes(data.items as Note[]);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : 'Unable to load notes',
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
  }, [relatedType, relatedId, reloadKey]);

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch('/notes', {
      method: 'POST',
      body: JSON.stringify({
        body,
        related_type: relatedType,
        related_id: relatedId,
      }),
    });

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    setBody('');
    setNotice('Note added.');
    setReloadKey((current) => current + 1);
    setBusy(false);
  }

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>Notes</h2>
        <span className="sec-note">
          {notes.length} {notes.length === 1 ? 'note' : 'notes'}
        </span>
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

      <form className="settings-panel" onSubmit={addNote}>
        <div className="field">
          <label htmlFor={`${relatedType}-note-body`}>Add a note</label>
          <textarea
            id={`${relatedType}-note-body`}
            rows={3}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Context, decisions, or a draft worth keeping"
            required
          />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn--sm" disabled={busy}>
            {busy ? 'Saving…' : 'Add note'}
          </button>
        </div>
      </form>

      {loading ? (
        <LoadingState label="Loading notes" variant="list" rows={3} />
      ) : notes.length === 0 ? (
        <EmptyState
          title="No notes yet."
          hint="Capture context, decisions, or a draft worth keeping."
          action={
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                document.getElementById(`${relatedType}-note-body`)?.focus()
              }
            >
              Add note
            </button>
          }
        />
      ) : (
        <ul className="record-note-list">
          {notes.map((note) => (
            <li className="record-note" key={note.id}>
              <p className="record-note-body">{note.body}</p>
              <div className="record-note-meta">
                {note.author?.name ?? 'Unknown author'} ·{' '}
                {formatDateTime(note.created_at)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
