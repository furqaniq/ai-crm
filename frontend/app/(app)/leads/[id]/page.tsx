'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import {
  formatDate,
  formatDateTime,
  initials,
  responseError,
  SOURCE_LABELS,
} from '@/lib/ui';
import {
  LeadForm,
  leadToValues,
  LeadValues,
  OwnerOption,
  valuesToPayload,
} from '@/components/lead-form';

interface LeadDetail {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  owner_id: string | null;
  owner: { id: string; name: string; email: string } | null;
  tags: string[];
  notes: string | null;
  score: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

interface TimelineEvent {
  id: string;
  type: string;
  title: string;
  at: string;
}

export default function LeadDetailPage() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;

  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) {
      return;
    }

    let cancelled = false;

    Promise.all([apiFetch(`/leads/${id}`), apiFetch('/leads/owners')])
      .then(async ([detail, ownerList]) => {
        if (!detail.ok) {
          throw new Error(await responseError(detail));
        }
        const data = await detail.json();
        const ownerData = ownerList.ok ? await ownerList.json() : { items: [] };
        if (!cancelled) {
          setLead(data.lead as LeadDetail);
          setTimeline(data.timeline as TimelineEvent[]);
          setOwners(ownerData.items as OwnerOption[]);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : 'Unable to load lead');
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
  }, [id]);

  async function save(values: LeadValues) {
    if (!id) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(valuesToPayload(values)),
    });

    if (!response.ok) {
      setError(await responseError(response));
    } else {
      const data = await response.json();
      setLead(data.lead as LeadDetail);
      setTimeline(data.timeline as TimelineEvent[]);
      setNotice('Lead saved.');
    }

    setBusy(false);
  }

  async function archive() {
    if (!id) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const response = await apiFetch(`/leads/${id}/archive`, { method: 'POST' });

    if (!response.ok) {
      setError(await responseError(response));
    } else {
      const data = await response.json();
      setLead(data.lead as LeadDetail);
      setTimeline(data.timeline as TimelineEvent[]);
      setNotice('Lead archived.');
    }

    setBusy(false);
  }

  async function remove() {
    if (!id) return;
    if (!window.confirm('Delete this lead permanently? This cannot be undone.')) {
      return;
    }

    setBusy(true);
    setError(null);

    const response = await apiFetch(`/leads/${id}`, { method: 'DELETE' });

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    router.push('/leads');
  }

  if (loading) {
    return <div className="empty">Loading lead…</div>;
  }

  if (!lead) {
    return (
      <section className="sec">
        <div className="empty">
          <strong>{error ?? 'Lead not found.'}</strong>
          <p>
            <Link href="/leads">Back to leads</Link>
          </p>
        </div>
      </section>
    );
  }

  const fullName = `${lead.first_name} ${lead.last_name}`;

  return (
    <>
      <section className="sec">
        <div className="sec-head">
          <h2>{fullName}</h2>
          <div className="sec-tools">
            <Link href="/leads" className="sec-link">
              Back to leads
            </Link>
            {!lead.archived_at && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={busy}
                onClick={() => void archive()}
              >
                Archive
              </button>
            )}
            {user?.role === 'admin' && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={busy}
                onClick={() => void remove()}
              >
                Delete permanently
              </button>
            )}
          </div>
        </div>

        {notice && (
          <p className="notice notice--ok" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="form-error section-error" role="status">
            {error}
          </p>
        )}
        {lead.archived_at && (
          <p className="notice" role="status">
            Archived on {formatDate(lead.archived_at)}.
          </p>
        )}

        <dl className="meta-grid">
          <div>
            <dt className="meta-label">Company</dt>
            <dd className="meta-value">{lead.company ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Email</dt>
            <dd className="meta-value">{lead.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Phone</dt>
            <dd className="meta-value">{lead.phone ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Source</dt>
            <dd className="meta-value">
              {SOURCE_LABELS[lead.source] ?? lead.source}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Status</dt>
            <dd className="meta-value">
              <span className="status">{lead.status}</span>
            </dd>
          </div>
          <div>
            <dt className="meta-label">Owner</dt>
            <dd className="meta-value">
              {lead.owner ? (
                <span className="lead-owner">
                  <span className="owner" aria-hidden="true">
                    {initials(lead.owner.name)}
                  </span>
                  {lead.owner.name}
                </span>
              ) : (
                <span className="lead-unassigned">Unassigned</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="meta-label">Score</dt>
            <dd className="meta-value mono">{lead.score ?? '—'}</dd>
          </div>
          <div>
            <dt className="meta-label">Created</dt>
            <dd className="meta-value mono">{formatDate(lead.created_at)}</dd>
          </div>
          <div>
            <dt className="meta-label">Tags</dt>
            <dd className="meta-value">
              {lead.tags.length === 0 ? (
                '—'
              ) : (
                <span className="tag-list">
                  {lead.tags.map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </span>
              )}
            </dd>
          </div>
        </dl>

        {lead.notes && (
          <div className="detail-notes">
            <div className="meta-label">Notes</div>
            <p>{lead.notes}</p>
          </div>
        )}
      </section>

      <section className="sec">
        <div className="sec-head">
          <h2>Timeline</h2>
          <span className="sec-note">Activity history</span>
        </div>

        <ol className="lead-timeline">
          {timeline.map((event) => (
            <li key={event.id} className="lead-timeline-item">
              <span className="lead-timeline-dot" aria-hidden="true" />
              <div>
                <div className="lead-timeline-title">{event.title}</div>
                <div className="lead-timeline-when">{formatDateTime(event.at)}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {!lead.archived_at && (
      <section className="sec">
        <div className="sec-head">
          <h2>Edit lead</h2>
          <span className="sec-note">Updates save to the CRM immediately</span>
        </div>

        <div className="settings-panel">
          <LeadForm
            key={`${lead.id}:${lead.updated_at}`}
            initial={leadToValues(lead)}
            owners={owners}
            allowUnassigned={user?.role !== 'rep'}
            submitLabel="Save changes"
            busy={busy}
            error={error}
            onSubmit={save}
          />
        </div>
      </section>
      )}
    </>
  );
}
