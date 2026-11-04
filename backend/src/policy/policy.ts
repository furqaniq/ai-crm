export type Role = 'admin' | 'manager' | 'rep';

export type Action = 'read' | 'create' | 'update' | 'delete';

export type ResourceType =
  | 'user'
  | 'profile'
  | 'settings'
  | 'pipeline'
  | 'stage'
  | 'lead'
  | 'opportunity'
  | 'activity'
  | 'booking'
  | 'note'
  | 'insight'
  | 'dashboard'
  | 'ai_model';

export interface Actor {
  id: string;
  role: Role;
}

export interface Resource {
  type: ResourceType;
  ownerId?: string | null;
}

const TEAM_RECORDS: ReadonlySet<ResourceType> = new Set([
  'lead',
  'opportunity',
  'activity',
  'booking',
]);

const OWNED_RECORDS: ReadonlySet<ResourceType> = TEAM_RECORDS;

function owns(actor: Actor, resource: Resource): boolean {
  return Boolean(resource.ownerId) && resource.ownerId === actor.id;
}

export function authorize(
  actor: Actor,
  action: Action,
  resource: Resource,
): boolean {
  if (resource.type === 'profile') {
    return (
      (action === 'read' || action === 'update') && owns(actor, resource)
    );
  }

  if (actor.role === 'admin') {
    return true;
  }

  if (resource.type === 'settings') {
    return action === 'read';
  }

  if (resource.type === 'ai_model') {
    return false;
  }

  if (resource.type === 'pipeline' || resource.type === 'stage') {
    if (action === 'read') {
      return true;
    }
    return actor.role === 'manager' && action === 'update';
  }

  if (TEAM_RECORDS.has(resource.type)) {
    if (action === 'create') {
      return true;
    }
    if (action === 'read' || action === 'update') {
      return actor.role === 'manager' || owns(actor, resource);
    }
    return false;
  }

  return false;
}

export function canViewRecord(actor: Actor, resource: Resource): boolean {
  return authorize(actor, 'read', resource);
}
