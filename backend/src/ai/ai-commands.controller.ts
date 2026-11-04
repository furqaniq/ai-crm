import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { Actor, Role } from '../policy/policy';
import { AiCommandsService } from './ai-commands.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('ai')
@UseGuards(AuthGuard)
export class AiCommandsController {
  constructor(private readonly commands: AiCommandsService) {}

  @Get('commands')
  list(@Req() request: AuthedRequest) {
    return this.commands.registry(actor(request));
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
