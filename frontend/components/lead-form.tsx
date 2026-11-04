'use client';

import { FormEvent, useState } from 'react';

export interface LeadValues {
  first_name: string;
  last_name: string;
  company: string;
  email: string;
  phone: string;
  company_domain: string;
  industry: string;
  company_size: string;
  source: string;
  status: string;
  tags: string;
  notes: string;
  owner_id: string;
}

export interface OwnerOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface DuplicateCandidate {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
}

export const SOURCE_OPTIONS = [
  { value: 'manual', label: 'Manual' },
  { value: 'web', label: 'Web form' },
  { value: 'referral', label: 'Referral' },
  { value: 'outbound', label: 'Outbound' },
  { value: 'import', label: 'Import' },
  { value: 'api', label: 'API' },
];

export const STATUS_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'converted', label: 'Converted' },
  { value: 'unqualified', label: 'Unqualified' },
];

export function emptyLeadValues(ownerId = ''): LeadValues {
  return {
    first_name: '',
    last_name: '',
    company: '',
    email: '',
    phone: '',
    company_domain: '',
    industry: '',
    company_size: '',
    source: 'manual',
    status: 'new',
    tags: '',
    notes: '',
    owner_id: ownerId,
  };
}

export function leadToValues(lead: {
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  company_domain?: string | null;
  industry?: string | null;
  company_size?: string | null;
  source: string;
  status: string;
  tags: string[];
  notes: string | null;
  owner_id: string | null;
}): LeadValues {
  return {
    first_name: lead.first_name,
    last_name: lead.last_name,
    company: lead.company ?? '',
    email: lead.email ?? '',
    phone: lead.phone ?? '',
    company_domain: lead.company_domain ?? '',
    industry: lead.industry ?? '',
    company_size: lead.company_size ?? '',
    source: lead.source,
    status: lead.status,
    tags: lead.tags.join(', '),
    notes: lead.notes ?? '',
    owner_id: lead.owner_id ?? '',
  };
}

export function valuesToPayload(values: LeadValues) {
  return {
    first_name: values.first_name,
    last_name: values.last_name,
    company: values.company || null,
    email: values.email || null,
    phone: values.phone || null,
    company_domain: values.company_domain || null,
    industry: values.industry || null,
    company_size: values.company_size || null,
    source: values.source,
    status: values.status,
    tags: values.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    notes: values.notes || null,
    owner_id: values.owner_id || null,
  };
}

export function LeadForm({
  initial,
  owners,
  allowUnassigned,
  submitLabel,
  busy,
  error,
  onSubmit,
}: {
  initial: LeadValues;
  owners: OwnerOption[];
  allowUnassigned: boolean;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (values: LeadValues) => void;
}) {
  const [values, setValues] = useState<LeadValues>(initial);

  function set<K extends keyof LeadValues>(key: K, value: LeadValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(values);
  }

  return (
    <form className="settings-form lead-form" onSubmit={handleSubmit}>
      <div className="form-row">
        <div className="field">
          <label htmlFor="lead-first-name">First name</label>
          <input
            id="lead-first-name"
            value={values.first_name}
            onChange={(event) => set('first_name', event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="lead-last-name">Last name</label>
          <input
            id="lead-last-name"
            value={values.last_name}
            onChange={(event) => set('last_name', event.target.value)}
            required
          />
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          <label htmlFor="lead-company">Company</label>
          <input
            id="lead-company"
            value={values.company}
            onChange={(event) => set('company', event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="lead-email">Email</label>
          <input
            id="lead-email"
            type="email"
            value={values.email}
            onChange={(event) => set('email', event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="lead-phone">Phone</label>
          <input
            id="lead-phone"
            value={values.phone}
            onChange={(event) => set('phone', event.target.value)}
          />
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          <label htmlFor="lead-domain">Company domain</label>
          <input
            id="lead-domain"
            value={values.company_domain}
            onChange={(event) => set('company_domain', event.target.value)}
            placeholder="example.com"
          />
        </div>

        <div className="field">
          <label htmlFor="lead-industry">Industry</label>
          <input
            id="lead-industry"
            value={values.industry}
            onChange={(event) => set('industry', event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="lead-size">Company size</label>
          <input
            id="lead-size"
            value={values.company_size}
            onChange={(event) => set('company_size', event.target.value)}
            placeholder="51-200"
          />
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          <label htmlFor="lead-source">Source</label>
          <select
            id="lead-source"
            className="select"
            value={values.source}
            onChange={(event) => set('source', event.target.value)}
          >
            {SOURCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="lead-status">Status</label>
          <select
            id="lead-status"
            className="select"
            value={values.status}
            onChange={(event) => set('status', event.target.value)}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {owners.length > 0 && (
          <div className="field">
            <label htmlFor="lead-owner">Owner</label>
            <select
              id="lead-owner"
              className="select"
              value={values.owner_id}
              onChange={(event) => set('owner_id', event.target.value)}
              disabled={owners.length === 1}
            >
              {allowUnassigned && <option value="">Unassigned</option>}
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="field">
        <label htmlFor="lead-tags">Tags</label>
        <input
          id="lead-tags"
          value={values.tags}
          onChange={(event) => set('tags', event.target.value)}
          placeholder="enterprise, inbound"
        />
      </div>

      <div className="field">
        <label htmlFor="lead-notes">Notes</label>
        <textarea
          id="lead-notes"
          rows={4}
          value={values.notes}
          onChange={(event) => set('notes', event.target.value)}
        />
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
