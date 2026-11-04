import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../common/api-error';
import { Action, Actor, ResourceType, Role, authorize } from './policy';

export const POLICY_KEY = 'policy';

interface PolicyMetadata {
  action: Action;
  type: ResourceType;
}

export const RequirePolicy = (action: Action, type: ResourceType) =>
  SetMetadata(POLICY_KEY, { action, type });

interface RequestWithActor {
  user?: { id: string; role: string };
}

@Injectable()
export class PolicyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const metadata = this.reflector.getAllAndOverride<PolicyMetadata>(
      POLICY_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!metadata) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithActor>();

    if (!request.user) {
      throw new ApiError(401, 'unauthenticated', 'Authentication required');
    }

    const actor: Actor = {
      id: request.user.id,
      role: request.user.role as Role,
    };

    if (!authorize(actor, metadata.action, { type: metadata.type })) {
      throw new ApiError(
        403,
        'forbidden',
        'You do not have permission to perform this action',
      );
    }

    return true;
  }
}
