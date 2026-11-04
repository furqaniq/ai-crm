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
import { OpportunitiesService } from './opportunities.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('opportunities')
@UseGuards(AuthGuard)
export class OpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get('owners')
  owners(@Req() request: AuthedRequest) {
    return this.opportunities.owners(actor(request));
  }

  @Get()
  list(
    @Req() request: AuthedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.opportunities.list(actor(request), query ?? {});
  }

  @Post()
  create(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.opportunities.create(actor(request), body ?? {});
  }

  @Get(':id')
  detail(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.opportunities.detail(actor(request), id);
  }

  @Patch(':id')
  update(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.opportunities.update(actor(request), id, body ?? {});
  }

  @Patch(':id/stage')
  moveStage(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.opportunities.moveStage(actor(request), id, body ?? {});
  }

  @Post(':id/win')
  @HttpCode(200)
  win(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.opportunities.win(actor(request), id);
  }

  @Post(':id/lose')
  @HttpCode(200)
  lose(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.opportunities.lose(actor(request), id, body ?? {});
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
