'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import {
  formatDate,
  initials,
  responseError,
  SOURCE_LABELS,
} from '@/lib/ui';
import { OwnerOption } from '@/components/lead-form';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

interface LeadRow {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  score: number | null;
  tags: string[];
  created_at: string;
  owner: { id: string; name: string } | null;
}

const LIMIT = 25;

export default function LeadsPage() {
  const { user } = useAuth();
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [owners, setOwners] = useState<OwnerOption[]>([]);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [owner, setOwner] = useState('');
  const [tags, setTags] = useState('');
  const [sort, setSort] = useState('created_at:desc');
  const [offset, setOffset] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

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

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();

    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (source) params.set('source', source);
    if (owner) params.set('owner', owner);
    if (tags) params.set('tags', tags);

    const [sortField, sortOrder] = sort.split(':');
    params.set('sort', sortField);
    params.set('order', sortOrder ?? 'desc');
    params.set('limit', String(LIMIT));
    params.set('offset', String(offset));

    setLoading(true);

    apiFetch(`/leads?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await responseError(response));
        }
        return response.json();
      })
      .then((data) => {
        setLeads(data.items as LeadRow[]);
        setTotal(data.total as number);
        setError(null);
      })
      .catch((caught: unknown) => {
        if ((caught as Error)?.name !== 'AbortError') {
          setError(caught instanceof Error ? caught.message : 'Unable to load leads');
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [search, status, source, owner, tags, sort, offset, reloadKey]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOffset(0);
    setSearch(searchInput.trim());
  }

  const canFilterOwner = user?.role !== 'rep';
  const hasFilters = Boolean(
    search || status || source || owner || tags,
  );

  function clearFilters() {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setSource('');
    setOwner('');
    setTags('');
    setOffset(0);
  }
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + LIMIT, total);

  return (
    <section className="sec">
      <div className="sec-head">
        <h2>All leads</h2>
        <div className="sec-tools">
          <span className="sec-note">{total} total</span>
          <Link href="/leads/new" className="btn btn--sm">
            New lead
          </Link>
        </div>
      </div>

      <form className="filters" onSubmit={applySearch}>
        <label className="sr-only" htmlFor="lead-search">
          Search leads
        </label>
        <input
          id="lead-search"
          className="search"
          type="search"
          placeholder="Search name, company, email"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />

        <select
          className="select"
          aria-label="Filter by status"
          value={status}
          onChange={(event) => {
            setOffset(0);
            setStatus(event.target.value);
          }}
        >
          <option value="">Active statuses</option>
          <option value="new">New</option>
          <option value="contacted">Contacted</option>
          <option value="qualified">Qualified</option>
          <option value="converted">Converted</option>
          <option value="unqualified">Unqualified</option>
        </select>

        <select
          className="select"
          aria-label="Filter by source"
          value={source}
          onChange={(event) => {
            setOffset(0);
            setSource(event.target.value);
          }}
        >
          <option value="">All sources</option>
          <option value="manual">Manual</option>
          <option value="web">Web form</option>
          <option value="referral">Referral</option>
          <option value="outbound">Outbound</option>
          <option value="import">Import</option>
          <option value="api">API</option>
        </select>

        {canFilterOwner && (
          <select
            className="select"
            aria-label="Filter by owner"
            value={owner}
            onChange={(event) => {
              setOffset(0);
              setOwner(event.target.value);
            }}
          >
            <option value="">All owners</option>
            <option value="me">Mine</option>
            <option value="unassigned">Unassigned</option>
            {owners.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        )}

        <input
          className="search search--sm"
          aria-label="Filter by tags"
          placeholder="Tags (comma separated)"
          value={tags}
          onChange={(event) => {
            setOffset(0);
            setTags(event.target.value);
          }}
        />

        <select
          className="select"
          aria-label="Sort leads"
          value={sort}
          onChange={(event) => {
            setOffset(0);
            setSort(event.target.value);
          }}
        >
          <option value="created_at:desc">Newest first</option>
          <option value="created_at:asc">Oldest first</option>
          <option value="updated_at:desc">Recently updated</option>
          <option value="name:asc">Name A–Z</option>
          <option value="company:asc">Company A–Z</option>
          <option value="score:desc">Score high–low</option>
        </select>

        <button type="submit" className="btn btn--sm btn--ghost">
          Search
        </button>
      </form>

      {error && !loading && (
        <ErrorState
          title="We could not load leads."
          message={error}
          onRetry={() => setReloadKey((current) => current + 1)}
        />
      )}

      {loading ? (
        <LoadingState label="Loading leads" variant="table" rows={6} />
      ) : error ? null : leads.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No leads match those filters.' : 'No leads yet.'}
          hint={
            hasFilters
              ? 'Clear the filters or search a different name, company, or tag.'
              : 'Add the first lead to start scoring and follow-up.'
          }
          action={
            hasFilters ? (
              <button type="button" className="btn btn--sm btn--ghost" onClick={clearFilters}>
                Clear filters
              </button>
            ) : (
              <Link href="/leads/new" className="btn btn--sm">
                Add lead
              </Link>
            )
          }
        />
      ) : (
        <div className="table-scroll">
          <table className="lead-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Contact</th>
                <th scope="col">Source</th>
                <th scope="col">Status</th>
                <th scope="col">Owner</th>
                <th scope="col">Tags</th>
                <th scope="col">Score</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id}>
                  <td>
                    <Link className="lead-name" href={`/leads/${lead.id}`}>
                      {lead.first_name} {lead.last_name}
                    </Link>
                    {lead.company && (
                      <div className="lead-sub">{lead.company}</div>
                    )}
                  </td>
                  <td>
                    {lead.email && <div>{lead.email}</div>}
                    {lead.phone && <div className="lead-sub">{lead.phone}</div>}
                    {!lead.email && !lead.phone && '—'}
                  </td>
                  <td>{SOURCE_LABELS[lead.source] ?? lead.source}</td>
                  <td>
                    <span className="status">{lead.status}</span>
                  </td>
                  <td>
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
                  </td>
                  <td>
                    {lead.tags.length === 0 ? '—' : lead.tags.join(', ')}
                  </td>
                  <td className="mono">{lead.score ?? '—'}</td>
                  <td className="mono">{formatDate(lead.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && leads.length > 0 && (
        <div className="pagination">
          <span>
            {start}–{end} of {total}
          </span>
          <div className="pagination-actions">
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - LIMIT))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              disabled={end >= total}
              onClick={() => setOffset(offset + LIMIT)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
