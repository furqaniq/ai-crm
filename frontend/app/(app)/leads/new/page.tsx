'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { responseError } from '@/lib/ui';
import {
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

  async function handleSubmit(values: LeadValues) {
    setBusy(true);
    setError(null);

    const response = await apiFetch('/leads', {
      method: 'POST',
      body: JSON.stringify(valuesToPayload(values)),
    });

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
        <LeadForm
          initial={emptyLeadValues(user?.id ?? '')}
          owners={owners}
          allowUnassigned={user?.role !== 'rep'}
          submitLabel="Create lead"
          busy={busy}
          error={error}
          onSubmit={handleSubmit}
        />
      </div>
    </section>
  );
}
