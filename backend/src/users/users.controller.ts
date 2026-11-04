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
import { PolicyGuard, RequirePolicy } from '../policy/policy.guard';
import { UsersService } from './users.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() request: AuthedRequest) {
    return { user: await this.users.me(request.user.id) };
  }

  @Patch('me')
  @UseGuards(AuthGuard)
  async updateMe(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      user: await this.users.updateProfile(request.user.id, body ?? {}),
    };
  }

  @Get()
  @UseGuards(AuthGuard, PolicyGuard)
  @RequirePolicy('read', 'user')
  list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.users.list(limit, offset);
  }

  @Post()
  @UseGuards(AuthGuard, PolicyGuard)
  @RequirePolicy('create', 'user')
  async create(@Body() body: Record<string, unknown>) {
    return { user: await this.users.create(body ?? {}) };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, PolicyGuard)
  @RequirePolicy('update', 'user')
  async update(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { user: await this.users.update(actor(request), id, body ?? {}) };
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @UseGuards(AuthGuard, PolicyGuard)
  @RequirePolicy('update', 'user')
  async deactivate(@Req() request: AuthedRequest, @Param('id') id: string) {
    return { user: await this.users.deactivate(actor(request), id) };
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
