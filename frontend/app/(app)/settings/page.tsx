'use client';

import { FormEvent, useEffect, useState } from 'react';
import { AuthUser, useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
}

interface OrgSettings {
  org_name: string;
  timezone: string;
  currency: string;
  working_hours: { days: number[]; start: string; end: string };
}

interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

const ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'manager', label: 'Manager' },
  { value: 'rep', label: 'Sales rep' },
];

const DAYS: [number, string][] = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [7, 'Sun'],
];

async function errorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    return data?.error?.message ?? 'Request failed';
  } catch {
    return 'Request failed';
  }
}

export default function SettingsPage() {
  const { user, updateUser } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsReloadKey, setSettingsReloadKey] = useState(0);

  const [orgName, setOrgName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [currency, setCurrency] = useState('USD');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('17:00');

  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [people, setPeople] = useState<UserRow[] | null>(null);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [peopleReloadKey, setPeopleReloadKey] = useState(0);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('rep');
  const [newUserPassword, setNewUserPassword] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      setSettingsLoading(true);
      setSettingsError(null);

      try {
        const response = await apiFetch('/settings');

        if (!response.ok) {
          throw new Error(await errorMessage(response));
        }

        const data = (await response.json()) as { settings: OrgSettings };

        if (!cancelled) {
          setOrgName(data.settings.org_name);
          setTimezone(data.settings.timezone);
          setCurrency(data.settings.currency);
          setDays(data.settings.working_hours.days);
          setStart(data.settings.working_hours.start);
          setEnd(data.settings.working_hours.end);
        }
      } catch (caught) {
        if (!cancelled) {
          setSettingsError(
            caught instanceof Error ? caught.message : 'Request failed',
          );
        }
      } finally {
        if (!cancelled) {
          setSettingsLoading(false);
        }
      }
    }

    void loadSettings();

    return () => {
      cancelled = true;
    };
  }, [settingsReloadKey]);

  useEffect(() => {
    setProfileName(user?.name ?? '');
  }, [user?.name]);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    let cancelled = false;
    setPeopleLoading(true);
    setPeopleError(null);

    apiFetch('/users?limit=100')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await errorMessage(response));
        }
        return response.json();
      })
      .then((data) => {
        if (!cancelled) {
          setPeople(data.items as UserRow[]);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setPeopleError(
            caught instanceof Error ? caught.message : 'Request failed',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPeopleLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin, peopleReloadKey]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('profile');
    setNotice(null);

    const response = await apiFetch('/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ name: profileName }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await errorMessage(response) });
    } else {
      const data = await response.json();
      updateUser({
        id: data.user.id,
        email: data.user.email,
        name: data.user.name,
        role: data.user.role,
      } satisfies AuthUser);
      setNotice({ kind: 'ok', text: 'Profile updated.' });
    }

    setBusy(null);
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('password');
    setNotice(null);

    const response = await apiFetch('/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await errorMessage(response) });
    } else {
      setCurrentPassword('');
      setNewPassword('');
      setNotice({ kind: 'ok', text: 'Password changed.' });
    }

    setBusy(null);
  }

  async function saveOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('organization');
    setNotice(null);

    const response = await apiFetch('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        org_name: orgName,
        timezone,
        currency,
        working_hours: { days, start, end },
      }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await errorMessage(response) });
    } else {
      setNotice({ kind: 'ok', text: 'Organization settings saved.' });
    }

    setBusy(null);
  }

  async function reloadPeople() {
    const response = await apiFetch('/users?limit=100');

    if (response.ok) {
      const data = await response.json();
      setPeople(data.items as UserRow[]);
    }
  }

  async function createPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('create-person');
    setNotice(null);

    const response = await apiFetch('/users', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        email: newEmail,
        role: newRole,
        password: newUserPassword,
      }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await errorMessage(response) });
    } else {
      setNewName('');
      setNewEmail('');
      setNewRole('rep');
      setNewUserPassword('');
      await reloadPeople();
      setNotice({ kind: 'ok', text: 'Person added.' });
    }

    setBusy(null);
  }

  async function changeRole(person: UserRow, role: string) {
    setBusy(person.id);
    setNotice(null);

    const response = await apiFetch(`/users/${person.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await errorMessage(response) });
    } else {
      const data = await response.json();
      setPeople((current) =>
        (current ?? []).map((row) =>
          row.id === person.id ? { ...row, ...data.user } : row,
        ),
      );
      setNotice({ kind: 'ok', text: `${person.name} is now ${role}.` });
    }

    setBusy(null);
  }

  async function deactivate(person: UserRow) {
    setBusy(person.id);
    setNotice(null);

    const response = await apiFetch(`/users/${person.id}/deactivate`, {
      method: 'POST',
    });

    if (!response.ok) {
      setNotice({ kind: 'error', text: await errorMessage(response) });
    } else {
      const data = await response.json();
      setPeople((current) =>
        (current ?? []).map((row) =>
          row.id === person.id ? { ...row, ...data.user } : row,
        ),
      );
      setNotice({ kind: 'ok', text: `${person.name} was deactivated.` });
    }

    setBusy(null);
  }

  function toggleDay(day: number) {
    setDays((current) =>
      current.includes(day)
        ? current.filter((value) => value !== day)
        : [...current, day].sort((a, b) => a - b),
    );
  }

  return (
    <>
      {notice && (
        <p
          className={`notice notice--${notice.kind}`}
          role="status"
          aria-live="polite"
        >
          {notice.text}
        </p>
      )}

      <section className="sec">
        <div className="sec-head">
          <h2>Profile</h2>
          <span className="sec-note">Your name and password</span>
        </div>

        <div className="settings-grid">
          <div className="settings-panel">
            <form className="settings-form" onSubmit={saveProfile}>
              <div className="field">
                <label htmlFor="profile-name">Display name</label>
                <input
                  id="profile-name"
                  value={profileName}
                  onChange={(event) => setProfileName(event.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="profile-email">Email</label>
                <input
                  id="profile-email"
                  value={user?.email ?? ''}
                  readOnly
                  disabled
                />
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn--sm"
                  disabled={busy !== null}
                >
                  Save profile
                </button>
              </div>
            </form>
          </div>

          <div className="settings-panel">
            <form className="settings-form" onSubmit={savePassword}>
              <div className="field">
                <label htmlFor="current-password">Current password</label>
                <input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="new-password">New password</label>
                <input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn--sm btn--ghost"
                  disabled={busy !== null}
                >
                  Change password
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="sec-head">
          <h2>Organization</h2>
          <span className="sec-note">
            {isAdmin
              ? 'Applies to everyone in this workspace'
              : 'Read-only — ask an admin to change these'}
          </span>
        </div>

        {settingsLoading ? (
          <LoadingState label="Loading organization settings" variant="detail" />
        ) : settingsError ? (
          <ErrorState
            title="We could not load organization settings."
            message={settingsError}
            onRetry={() => setSettingsReloadKey((current) => current + 1)}
          />
        ) : (
        <div className="settings-panel">
          <form className="settings-form" onSubmit={saveOrganization}>
            <div className="form-row">
              <div className="field">
                <label htmlFor="org-name">Organization name</label>
                <input
                  id="org-name"
                  value={orgName}
                  onChange={(event) => setOrgName(event.target.value)}
                  disabled={!isAdmin}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="org-timezone">Timezone</label>
                <input
                  id="org-timezone"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  disabled={!isAdmin}
                  placeholder="UTC"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="org-currency">Currency</label>
                <input
                  id="org-currency"
                  value={currency}
                  onChange={(event) =>
                    setCurrency(event.target.value.toUpperCase())
                  }
                  disabled={!isAdmin}
                  maxLength={3}
                  minLength={3}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label htmlFor="work-start">Working hours start</label>
                <input
                  id="work-start"
                  type="time"
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                  disabled={!isAdmin}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="work-end">Working hours end</label>
                <input
                  id="work-end"
                  type="time"
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                  disabled={!isAdmin}
                  required
                />
              </div>

              <div className="field">
                <span id="work-days-label">Working days</span>
                <div
                  className="day-checks"
                  role="group"
                  aria-labelledby="work-days-label"
                >
                  {DAYS.map(([value, label]) => (
                    <label key={value} className="day-check">
                      <input
                        type="checkbox"
                        checked={days.includes(value)}
                        onChange={() => toggleDay(value)}
                        disabled={!isAdmin}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {isAdmin && (
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn--sm"
                  disabled={busy !== null || days.length === 0}
                >
                  Save settings
                </button>
              </div>
            )}
          </form>
        </div>
        )}
      </section>

      {isAdmin && (
        <section className="sec">
          <div className="sec-head">
            <h2>People</h2>
            <span className="sec-note">{people?.length ?? 0} in this workspace</span>
          </div>

          {peopleLoading ? (
            <LoadingState label="Loading people" variant="table" rows={4} />
          ) : peopleError ? (
            <ErrorState
              title="We could not load people."
              message={peopleError}
              onRetry={() => setPeopleReloadKey((current) => current + 1)}
            />
          ) : (
          <>
          <div className="settings-panel">
            <form className="settings-form" onSubmit={createPerson}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="person-name">Name</label>
                  <input
                    id="person-name"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="person-email">Email</label>
                  <input
                    id="person-email"
                    type="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="person-role">Role</label>
                  <select
                    id="person-role"
                    className="select"
                    value={newRole}
                    onChange={(event) => setNewRole(event.target.value)}
                  >
                    {ROLES.map((role) => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="person-password">Temporary password</label>
                  <input
                    id="person-password"
                    type="password"
                    value={newUserPassword}
                    onChange={(event) => setNewUserPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </div>
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn--sm"
                  disabled={busy !== null}
                >
                  Add person
                </button>
              </div>
            </form>
          </div>

          {people && people.length === 0 ? (
            <EmptyState
              title="No people yet."
              hint="Add a teammate with the form above to give them access."
              action={
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => document.getElementById('person-name')?.focus()}
                >
                  Add person
                </button>
              }
            />
          ) : (
          <div className="table-scroll">
            <table className="lead-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {people?.map((person) => (
                  <tr key={person.id}>
                    <td>
                      <span className="lead-name">{person.name}</span>
                      {person.id === user?.id && (
                        <span className="lead-sub"> You</span>
                      )}
                    </td>
                    <td>{person.email}</td>
                    <td>
                      <select
                        className="select"
                        aria-label={`Role for ${person.name}`}
                        value={person.role}
                        disabled={person.id === user?.id || busy !== null}
                        onChange={(event) =>
                          void changeRole(person, event.target.value)
                        }
                      >
                        {ROLES.map((role) => (
                          <option key={role.value} value={role.value}>
                            {role.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span
                        className={
                          person.is_active ? 'status' : 'status status--flag'
                        }
                      >
                        {person.is_active ? 'active' : 'inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={
                            person.id === user?.id ||
                            !person.is_active ||
                            busy !== null
                          }
                          onClick={() => void deactivate(person)}
                        >
                          Deactivate
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
          </>
          )}
        </section>
      )}
    </>
  );
}
