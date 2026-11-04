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
import { AvailabilityService } from './availability.service';
import { BookingsService } from './bookings.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('bookings')
@UseGuards(AuthGuard)
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get('types')
  types() {
    return this.bookings.types();
  }

  @Get('public-link')
  publicLink(@Req() request: AuthedRequest) {
    return this.bookings.publicLink(actor(request));
  }

  @Get('reminders')
  reminders(@Req() request: AuthedRequest) {
    return this.bookings.reminders(actor(request));
  }

  @Get('availability')
  slots(
    @Req() request: AuthedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.availability.slots(actor(request), query ?? {});
  }

  @Get()
  list(
    @Req() request: AuthedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.bookings.list(actor(request), query ?? {});
  }

  @Post()
  create(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.bookings.create(actor(request), body ?? {});
  }

  @Get(':id')
  detail(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.bookings.detail(actor(request), id);
  }

  @Patch(':id')
  update(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.bookings.update(actor(request), id, body ?? {});
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.bookings.cancel(actor(request), id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  complete(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.bookings.complete(actor(request), id);
  }

  @Post(':id/no-show')
  @HttpCode(200)
  noShow(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.bookings.noShow(actor(request), id);
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
