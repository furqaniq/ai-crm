import { Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { Actor, Role } from '../policy/policy';
import { InsightsService } from './insights.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('insights')
@UseGuards(AuthGuard)
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get()
  list(@Req() request: AuthedRequest) {
    return this.insights.list(actor(request));
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Req() request: AuthedRequest) {
    return this.insights.list(actor(request));
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
