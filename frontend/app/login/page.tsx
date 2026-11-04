'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@demo.com', password: 'Demo@1234' },
  { role: 'Manager', email: 'manager@demo.com', password: 'Demo@1234' },
  { role: 'Sales rep', email: 'rep@demo.com', password: 'Demo@1234' },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace('/dashboard');
    }
  }, [loading, user, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(email, password);
      router.replace('/dashboard');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="gate">
      <section className="gate-left">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Relay</span>
        </div>

        <div>
          <h1 className="gate-title">Every deal on one track.</h1>
          <p className="gate-sub">
            Relay keeps leads, pipeline, and bookings in one place, with an
            agent that drafts follow-ups and flags what needs your attention.
          </p>

          <div className="track" aria-hidden="true">
            <div className="track-line" />
            <ol className="stations">
              <li>New</li>
              <li>Qualified</li>
              <li>Proposal</li>
              <li>Negotiation</li>
              <li>Won</li>
            </ol>
            <div className="runner">Harborline Goods · $58,000</div>
          </div>
        </div>

        <div className="demo">
          <div className="demo-caption">Demo accounts</div>
          <table>
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">Email</th>
                <th scope="col">Password</th>
              </tr>
            </thead>
            <tbody>
              {DEMO_ACCOUNTS.map((account) => (
                <tr key={account.email}>
                  <td>{account.role}</td>
                  <td className="mono">{account.email}</td>
                  <td className="mono">{account.password}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="gate-right">
        <form className="form" onSubmit={handleSubmit}>
          <h2 className="form-title">Sign in</h2>
          <p className="form-meta">Use the demo accounts listed on the left.</p>

          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}

          <button className="btn btn--block" type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="form-hint">
            Need an account? Ask your admin to invite you from Settings → People.
          </p>
        </form>
      </section>
    </main>
  );
}
