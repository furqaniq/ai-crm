import { Injectable } from '@nestjs/common';
import { Algorithm, hash, verify as verifyPassword } from '@node-rs/argon2';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor } from '../policy/policy';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

interface UserWithHash extends User {
  password_hash: string;
}

const PUBLIC_COLUMNS =
  'id, email, name, role, is_active, created_at, updated_at';
const ROLES = new Set(['admin', 'manager', 'rep']);
const MIN_PASSWORD_LENGTH = 8;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class UsersService {
  constructor(private readonly db: DatabaseService) {}

  async list(limitInput: unknown, offsetInput: unknown) {
    const limit = clamp(Math.trunc(Number(limitInput) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(offsetInput) || 0));

    const [rows, total] = await Promise.all([
      this.db.query<User>(
        `SELECT ${PUBLIC_COLUMNS} FROM users
         ORDER BY created_at ASC, email ASC
         LIMIT $1 OFFSET $2`,
        [limit, offset],
      ),
      this.db.query<{ count: number }>('SELECT count(*)::int AS count FROM users'),
    ]);

    return {
      items: rows.rows,
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async create(body: Record<string, unknown>): Promise<User> {
    const fields: ErrorFields = {};
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const role = typeof body?.role === 'string' ? body.role : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!isEmail(email)) {
      fields.email = 'A valid email is required';
    }
    if (!name) {
      fields.name = 'Name is required';
    }
    if (!ROLES.has(role)) {
      fields.role = 'Role must be admin, manager, or rep';
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      fields.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    }
    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    const passwordHash = await hash(password, { algorithm: Algorithm.Argon2id });

    try {
      const result = await this.db.query<User>(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, $2, $3, $4)
         RETURNING ${PUBLIC_COLUMNS}`,
        [email.toLowerCase(), passwordHash, name, role],
      );

      return result.rows[0];
    } catch (error) {
      throw translateUniqueViolation(error, 'That email is already in use');
    }
  }

  async update(
    actor: Actor,
    id: string,
    body: Record<string, unknown>,
  ): Promise<User> {
    const target = await this.findOrFail(id);
    const fields: ErrorFields = {};
    const changes: Record<string, unknown> = {};

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) {
        fields.name = 'Name is required';
      } else {
        changes.name = name;
      }
    }

    if ('email' in body) {
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!isEmail(email)) {
        fields.email = 'A valid email is required';
      } else {
        changes.email = email;
      }
    }

    if ('role' in body) {
      const role = typeof body.role === 'string' ? body.role : '';
      if (!ROLES.has(role)) {
        fields.role = 'Role must be admin, manager, or rep';
      } else {
        changes.role = role;
      }
    }

    if ('is_active' in body) {
      if (typeof body.is_active !== 'boolean') {
        fields.is_active = 'is_active must be a boolean';
      } else {
        changes.is_active = body.is_active;
      }
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (changes.is_active === false && target.id === actor.id) {
      throw new ApiError(
        422,
        'cannot_deactivate_self',
        'You cannot deactivate your own account',
      );
    }

    await this.assertLastAdminSurvives(target, changes);

    const sets: string[] = [];
    const values: unknown[] = [];

    for (const [column, value] of Object.entries(changes)) {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    }

    if (sets.length === 0) {
      return target;
    }

    sets.push('updated_at = now()');
    values.push(id);

    try {
      const result = await this.db.query<User>(
        `UPDATE users SET ${sets.join(', ')}
         WHERE id = $${values.length}
         RETURNING ${PUBLIC_COLUMNS}`,
        values,
      );

      return result.rows[0];
    } catch (error) {
      throw translateUniqueViolation(error, 'That email is already in use');
    }
  }

  deactivate(actor: Actor, id: string): Promise<User> {
    return this.update(actor, id, { is_active: false });
  }

  async me(id: string): Promise<User> {
    return this.findOrFail(id);
  }

  async updateProfile(
    id: string,
    body: Record<string, unknown>,
  ): Promise<User> {
    const row = await this.findWithHashOrFail(id);
    const fields: ErrorFields = {};
    const sets: string[] = [];
    const values: unknown[] = [];

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) {
        fields.name = 'Name is required';
      } else {
        values.push(name);
        sets.push(`name = $${values.length}`);
      }
    }

    if ('newPassword' in body) {
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword =
        typeof body.newPassword === 'string' ? body.newPassword : '';

      if (!currentPassword) {
        fields.currentPassword = 'Current password is required';
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        fields.newPassword = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
      }

      if (Object.keys(fields).length === 0) {
        const matches = await verifyPassword(
          row.password_hash,
          currentPassword,
        ).catch(() => false);

        if (!matches) {
          fields.currentPassword = 'Current password is incorrect';
        }
      }

      if (Object.keys(fields).length === 0) {
        const passwordHash = await hash(newPassword, {
          algorithm: Algorithm.Argon2id,
        });
        values.push(passwordHash);
        sets.push(`password_hash = $${values.length}`);
      }
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    if (sets.length === 0) {
      return row;
    }

    sets.push('updated_at = now()');
    values.push(id);

    const result = await this.db.query<User>(
      `UPDATE users SET ${sets.join(', ')}
       WHERE id = $${values.length}
       RETURNING ${PUBLIC_COLUMNS}`,
      values,
    );

    return result.rows[0];
  }

  private async assertLastAdminSurvives(
    target: User,
    changes: Record<string, unknown>,
  ): Promise<void> {
    const losesAdmin =
      target.role === 'admin' &&
      target.is_active &&
      (changes.role !== undefined && changes.role !== 'admin' ||
        changes.is_active === false);

    if (!losesAdmin) {
      return;
    }

    const result = await this.db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM users
       WHERE role = 'admin' AND is_active = true`,
    );

    if (result.rows[0].count <= 1) {
      throw new ApiError(
        422,
        'last_admin',
        'At least one active Admin is required',
      );
    }
  }

  private async findOrFail(id: string): Promise<User> {
    if (!UUID.test(id)) {
      throw notFound();
    }

    const result = await this.db.query<User>(
      `SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`,
      [id],
    );

    if (!result.rows[0]) {
      throw notFound();
    }

    return result.rows[0];
  }

  private async findWithHashOrFail(id: string): Promise<UserWithHash> {
    if (!UUID.test(id)) {
      throw notFound();
    }

    const result = await this.db.query<UserWithHash>(
      `SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE id = $1`,
      [id],
    );

    if (!result.rows[0]) {
      throw notFound();
    }

    return result.rows[0];
  }
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'User not found');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function translateUniqueViolation(error: unknown, message: string): unknown {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === '23505'
  ) {
    return new ApiError(409, 'conflict', message);
  }

  return error;
}
