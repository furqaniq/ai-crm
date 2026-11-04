import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { Actor, Role } from '../policy/policy';
import { ActivitiesService } from './activities.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('activities')
@UseGuards(AuthGuard)
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get()
  list(
    @Req() request: AuthedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.activities.list(actor(request), query ?? {});
  }

  @Post()
  create(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.activities.create(actor(request), body ?? {});
  }

  @Get('reminders')
  reminders(@Req() request: AuthedRequest) {
    return this.activities.reminders(actor(request));
  }

  @Get(':id')
  detail(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.activities.detail(actor(request), id);
  }

  @Patch(':id')
  update(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.activities.update(actor(request), id, body ?? {});
  }

  @Post(':id/complete')
  @HttpCode(200)
  complete(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.activities.complete(actor(request), id);
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
