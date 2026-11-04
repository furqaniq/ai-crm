import { Injectable } from '@nestjs/common';
import { verify as verifyPassword } from '@node-rs/argon2';
import { randomUUID } from 'crypto';
import { SignOptions, sign, verify } from 'jsonwebtoken';
import { ApiError } from '../common/api-error';
import { DatabaseService } from '../database/database.service';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  password_hash: string;
  is_active: boolean;
}

const RATE_LIMIT_WINDOW_MS = Number(
  process.env.AUTH_RATE_LIMIT_WINDOW_MS ?? 60_000,
);
const RATE_LIMIT_ATTEMPTS = Number(
  process.env.AUTH_RATE_LIMIT_ATTEMPTS ?? 5,
);

@Injectable()
export class AuthService {
  private readonly attempts = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(private readonly db: DatabaseService) {}

  async login(
    email: unknown,
    password: unknown,
    ip = 'unknown',
  ): Promise<{ accessToken: string; refreshToken: string; user: AuthUser }> {
    const fields: Record<string, string> = {};
    if (typeof email !== 'string' || !email.trim()) {
      fields.email = 'Email is required';
    }
    if (typeof password !== 'string' || !password) {
      fields.password = 'Password is required';
    }
    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    this.checkRateLimit(email as string, ip);

    const result = await this.db.query<UserRow>(
      `SELECT id, email, name, role, password_hash, is_active
       FROM users
       WHERE lower(email) = lower($1)`,
      [email],
    );
    const row = result.rows[0];

    const passwordMatches = row
      ? await verifyPassword(row.password_hash, password as string).catch(
          () => false,
        )
      : false;

    if (!row || !row.is_active || !passwordMatches) {
      throw new ApiError(401, 'invalid_credentials', 'Invalid credentials');
    }

    const user = this.toUser(row);

    return { ...this.issueTokens(user), user };
  }

  async refresh(
    token: unknown,
  ): Promise<{ accessToken: string; refreshToken: string; user: AuthUser }> {
    if (typeof token !== 'string' || !token) {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }

    let payload: { sub?: string; type?: string };

    try {
      payload = verify(token, this.secret()) as { sub?: string; type?: string };
    } catch {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }

    if (payload.type !== 'refresh' || !payload.sub) {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }

    const result = await this.db.query<UserRow>(
      `SELECT id, email, name, role, password_hash, is_active
       FROM users
       WHERE id = $1 AND is_active = true`,
      [payload.sub],
    );
    const row = result.rows[0];

    if (!row) {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }

    const user = this.toUser(row);

    return { ...this.issueTokens(user), user };
  }

  private checkRateLimit(email: string, ip: string): void {
    const key = `${email.toLowerCase()}|${ip}`;
    const now = Date.now();
    const entry = this.attempts.get(key);

    if (!entry || entry.resetAt <= now) {
      this.attempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      return;
    }

    entry.count += 1;

    if (entry.count > RATE_LIMIT_ATTEMPTS) {
      throw new ApiError(429, 'rate_limited', 'Too many attempts');
    }
  }

  private toUser(row: UserRow): AuthUser {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
    };
  }

  private issueTokens(user: AuthUser): {
    accessToken: string;
    refreshToken: string;
  } {
    const secret = this.secret();
    const accessToken = sign(
      { sub: user.id, email: user.email, role: user.role, type: 'access' },
      secret,
      {
        expiresIn: (process.env.JWT_EXPIRES ??
          '15m') as SignOptions['expiresIn'],
      },
    );
    const refreshToken = sign(
      { sub: user.id, type: 'refresh', jti: randomUUID() },
      secret,
      { expiresIn: '7d' },
    );

    return { accessToken, refreshToken };
  }

  private secret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }
    return secret;
  }
}
