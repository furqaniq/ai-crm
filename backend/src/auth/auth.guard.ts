import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { verify } from 'jsonwebtoken';
import { ApiError } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { AuthUser } from './auth.service';

interface AccessPayload {
  sub?: string;
  type?: string;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined>; user?: AuthUser }>();
    const header = request.headers.authorization;

    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }

    try {
      const payload = verify(header.slice(7), this.secret()) as AccessPayload;

      if (payload.type !== 'access' || !payload.sub) {
        throw new Error('not an access token');
      }

      const result = await this.db.query<AuthUser>(
        `SELECT id, email, name, role
         FROM users
         WHERE id = $1 AND is_active = true`,
        [payload.sub],
      );
      const user = result.rows[0];

      if (!user) {
        throw new Error('inactive or missing user');
      }

      request.user = user;
      return true;
    } catch {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }
  }

  private secret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }
    return secret;
  }
}
