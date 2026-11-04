import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { PolicyGuard, RequirePolicy } from '../policy/policy.guard';
import { AiModelService } from './ai-model.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('ai')
@UseGuards(AuthGuard, PolicyGuard)
export class AiModelController {
  constructor(private readonly models: AiModelService) {}

  @Get('model')
  @RequirePolicy('read', 'ai_model')
  get(@Req() request: AuthedRequest) {
    return this.models.options(request.user.id);
  }

  @Put('model')
  @RequirePolicy('update', 'ai_model')
  update(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.models.select(request.user.id, body ?? {});
  }
}
