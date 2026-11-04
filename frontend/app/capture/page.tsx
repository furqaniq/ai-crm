'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { responseError } from '@/lib/ui';
import { DuplicateCandidate } from '@/components/lead-form';

interface PublicLeadValues {
  first_name: string;
  last_name: string;
  company: string;
  email: string;
  phone: string;
  notes: string;
  website: string;
}

const EMPTY: PublicLeadValues = {
  first_name: '',
  last_name: '',
  company: '',
  email: '',
  phone: '',
  notes: '',
  website: '',
};

export default function CapturePage() {
  const [values, setValues] = useState<PublicLeadValues>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [duplicate, setDuplicate] = useState<DuplicateCandidate[] | null>(null);

  function set<K extends keyof PublicLeadValues>(
    key: K,
    value: PublicLeadValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function send(confirmed = false) {
    setBusy(true);
    setError(null);
    setDuplicate(null);

    const response = await apiFetch('/public/leads', {
      method: 'POST',
      body: JSON.stringify({
        first_name: values.first_name,
        last_name: values.last_name,
        company: values.company || null,
        email: values.email || null,
        phone: values.phone || null,
        notes: values.notes || null,
        website: values.website,
        ...(confirmed ? { duplicate_confirmed: true } : {}),
      }),
    });

    if (response.status === 200) {
      const data = await response.json();

      if (data.duplicate) {
        setDuplicate(data.candidates as DuplicateCandidate[]);
        setBusy(false);
        return;
      }
    }

    if (!response.ok) {
      setError(await responseError(response));
      setBusy(false);
      return;
    }

    setSent(true);
    setBusy(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(false);
  }

  return (
    <main className="capture">
      <div className="capture-panel">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Relay</span>
        </div>

        {sent ? (
          <div className="capture-success" role="status">
            <h1 className="capture-title">Thanks — we have your details.</h1>
            <p className="capture-sub">
              Someone from the team will follow up shortly.
            </p>
            <p className="form-hint">
              Team member? <Link href="/login">Sign in</Link>
            </p>
          </div>
        ) : (
          <>
            <h1 className="capture-title">Tell us about yourself.</h1>
            <p className="capture-sub">
              Share your details and we will get back to you. No account needed.
            </p>

            <form className="capture-form" onSubmit={handleSubmit}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="capture-first">First name</label>
                  <input
                    id="capture-first"
                    value={values.first_name}
                    onChange={(event) => set('first_name', event.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="capture-last">Last name</label>
                  <input
                    id="capture-last"
                    value={values.last_name}
                    onChange={(event) => set('last_name', event.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="capture-company">Company</label>
                <input
                  id="capture-company"
                  value={values.company}
                  onChange={(event) => set('company', event.target.value)}
                />
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="capture-email">Email</label>
                  <input
                    id="capture-email"
                    type="email"
                    value={values.email}
                    onChange={(event) => set('email', event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="capture-phone">Phone</label>
                  <input
                    id="capture-phone"
                    value={values.phone}
                    onChange={(event) => set('phone', event.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="capture-notes">How can we help?</label>
                <textarea
                  id="capture-notes"
                  rows={4}
                  value={values.notes}
                  onChange={(event) => set('notes', event.target.value)}
                />
              </div>

              <div className="hp-field" aria-hidden="true">
                <label htmlFor="capture-website">Website</label>
                <input
                  id="capture-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={values.website}
                  onChange={(event) => set('website', event.target.value)}
                />
              </div>

              {duplicate && (
                <div className="notice notice--error duplicate-warning" role="status">
                  <strong>We may already have your details.</strong>
                  <p>A matching record already exists. You can still submit.</p>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={busy}
                      onClick={() => void send(true)}
                    >
                      Submit anyway
                    </button>
                  </div>
                </div>
              )}

              {error && <p className="form-error">{error}</p>}

              <div className="form-actions">
                <button type="submit" className="btn btn--block" disabled={busy}>
                  {busy ? 'Sending…' : 'Send my details'}
                </button>
              </div>
            </form>

            <p className="form-hint">
              Team member? <Link href="/login">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
