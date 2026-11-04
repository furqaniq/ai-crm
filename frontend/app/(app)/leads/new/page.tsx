'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { responseError } from '@/lib/ui';
import {
  DuplicateCandidate,
  emptyLeadValues,
  LeadForm,
  LeadValues,
  OwnerOption,
  valuesToPayload,
} from '@/components/lead-form';

export default function NewLeadPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateCandidate[] | null>(null);
  const [pending, setPending] = useState<LeadValues | null>(null);

  useEffect(() => {
    let cancelled = false;

    apiFetch('/leads/owners')
      .then((response) => (response.ok ? response.json() : { items: [] }))
      .then((data) => {
        if (!cancelled) {
          setOwners(data.items as OwnerOption[]);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(values: LeadValues, duplicateConfirmed: boolean) {
    setBusy(true);
    setError(null);
    setDuplicate(null);

    const response = await apiFetch('/leads', {
      method: 'POST',
      body: JSON.stringify({
        ...valuesToPayload(values),
        ...(duplicateConfirmed ? { duplicate_confirmed: true } : {}),
      }),
    });

    if (response.status === 200) {
      const data = await response.json();

      if (data.duplicate) {
        setDuplicate(data.candidates as DuplicateCandidate[]);
        setPending(values);
        setBusy(false);
        return;
      }
    }

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    const data = await response.json();
    router.push(`/leads/${data.lead.id}`);
  }

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>New lead</h2>
        <span className="sec-note">Capture a prospect and assign an owner</span>
      </div>

      <div className="settings-panel">
        {duplicate && (
          <div className="notice notice--error duplicate-warning" role="status">
            <strong>Possible duplicate found.</strong>
            <p>These leads already match that email or phone number:</p>
            <ul>
              {duplicate.map((candidate) => (
                <li key={candidate.id}>
                  {candidate.first_name} {candidate.last_name}
                  {candidate.company ? ` · ${candidate.company}` : ''}
                </li>
              ))}
            </ul>
            <div className="form-actions">
              <button
                type="button"
                className="btn btn--sm"
                disabled={busy || !pending}
                onClick={() => pending && void submit(pending, true)}
              >
                Create anyway
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={busy}
                onClick={() => setDuplicate(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <LeadForm
          initial={emptyLeadValues(user?.id ?? '')}
          owners={owners}
          allowUnassigned={user?.role !== 'rep'}
          submitLabel="Create lead"
          busy={busy}
          error={error}
          onSubmit={(values) => void submit(values, false)}
        />
      </div>
    </section>
  );
}
