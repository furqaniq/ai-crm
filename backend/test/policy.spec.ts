import { Actor, Resource, authorize, canViewRecord } from '../src/policy/policy';

const admin: Actor = { id: 'admin-1', role: 'admin' };
const manager: Actor = { id: 'manager-1', role: 'manager' };
const rep: Actor = { id: 'rep-1', role: 'rep' };

function allowed(
  actor: Actor,
  action: 'read' | 'create' | 'update' | 'delete',
  resource: Resource,
): boolean {
  return authorize(actor, action, resource);
}

describe('policy matrix', () => {
  it('gives admins every action on every resource', () => {
    const resources: Resource[] = [
      { type: 'user' },
      { type: 'settings' },
      { type: 'pipeline' },
      { type: 'lead', ownerId: 'someone-else' },
      { type: 'opportunity', ownerId: null },
    ];

    for (const resource of resources) {
      for (const action of ['read', 'create', 'update', 'delete'] as const) {
        expect(allowed(admin, action, resource)).toBe(true);
      }
    }
  });

  it('lets managers read and update team-wide records but not manage users or settings', () => {
    for (const type of ['lead', 'opportunity', 'activity', 'booking'] as const) {
      expect(allowed(manager, 'read', { type, ownerId: 'rep-1' })).toBe(true);
      expect(allowed(manager, 'update', { type, ownerId: 'rep-1' })).toBe(true);
      expect(allowed(manager, 'create', { type })).toBe(true);
    }

    expect(allowed(manager, 'read', { type: 'pipeline' })).toBe(true);
    expect(allowed(manager, 'update', { type: 'pipeline' })).toBe(true);
    expect(allowed(manager, 'update', { type: 'settings' })).toBe(false);
    expect(allowed(manager, 'read', { type: 'user' })).toBe(false);
    expect(allowed(manager, 'create', { type: 'user' })).toBe(false);
  });

  it('scopes sales reps to their own records', () => {
    expect(allowed(rep, 'read', { type: 'lead', ownerId: 'rep-1' })).toBe(true);
    expect(allowed(rep, 'update', { type: 'opportunity', ownerId: 'rep-1' })).toBe(
      true,
    );
    expect(allowed(rep, 'read', { type: 'lead', ownerId: 'rep-2' })).toBe(false);
    expect(allowed(rep, 'update', { type: 'lead', ownerId: 'rep-2' })).toBe(
      false,
    );
    expect(allowed(rep, 'read', { type: 'lead', ownerId: null })).toBe(false);
    expect(allowed(rep, 'update', { type: 'lead', ownerId: null })).toBe(false);
    expect(allowed(rep, 'read', { type: 'lead' })).toBe(false);
  });

  it('lets sales reps create records and read pipelines but not delete them', () => {
    expect(allowed(rep, 'create', { type: 'lead' })).toBe(true);
    expect(allowed(rep, 'create', { type: 'opportunity' })).toBe(true);
    expect(allowed(rep, 'create', { type: 'activity' })).toBe(true);
    expect(allowed(rep, 'create', { type: 'booking' })).toBe(true);
    expect(allowed(rep, 'read', { type: 'pipeline' })).toBe(true);
    expect(allowed(rep, 'update', { type: 'pipeline' })).toBe(false);
    expect(allowed(rep, 'delete', { type: 'lead', ownerId: 'rep-1' })).toBe(
      false,
    );
    expect(allowed(rep, 'read', { type: 'user' })).toBe(false);
    expect(allowed(rep, 'read', { type: 'settings' })).toBe(true);
    expect(allowed(rep, 'update', { type: 'settings' })).toBe(false);
  });

  it('allows every role to read and update only their own profile', () => {
    for (const actor of [admin, manager, rep]) {
      expect(
        allowed(actor, 'read', { type: 'profile', ownerId: actor.id }),
      ).toBe(true);
      expect(
        allowed(actor, 'update', { type: 'profile', ownerId: actor.id }),
      ).toBe(true);
      expect(
        allowed(actor, 'update', { type: 'profile', ownerId: 'someone-else' }),
      ).toBe(false);
    }
  });

  it('lets admins and managers see unassigned records, and scopes reps out', () => {
    expect(canViewRecord(admin, { type: 'lead', ownerId: null })).toBe(true);
    expect(canViewRecord(manager, { type: 'lead', ownerId: null })).toBe(true);
    expect(canViewRecord(rep, { type: 'lead', ownerId: null })).toBe(false);
  });
});
