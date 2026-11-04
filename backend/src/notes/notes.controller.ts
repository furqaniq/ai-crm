import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { Actor, Role } from '../policy/policy';
import { NotesService } from './notes.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('notes')
@UseGuards(AuthGuard)
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  list(
    @Req() request: AuthedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.notes.list(actor(request), query ?? {});
  }

  @Post()
  create(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.notes.create(actor(request), body ?? {});
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
