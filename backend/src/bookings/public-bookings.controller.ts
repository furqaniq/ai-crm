import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { PublicBookingsService } from './public-bookings.service';

@Controller('public/bookings')
export class PublicBookingsController {
  constructor(private readonly bookings: PublicBookingsService) {}

  @Get(':token')
  config(@Param('token') token: string) {
    return this.bookings.config(token);
  }

  @Get(':token/availability')
  slots(
    @Param('token') token: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.bookings.slots(token, query ?? {});
  }

  @Post(':token')
  create(
    @Param('token') token: string,
    @Body() body: Record<string, unknown>,
    @Req() request: Request,
  ) {
    return this.bookings.create(token, body ?? {}, clientIp(request));
  }
}

function clientIp(request: Request): string {
  const header = request.headers['x-forwarded-for'];
  const forwarded = Array.isArray(header) ? header[0] : header;

  return forwarded?.split(',')[0]?.trim() || request.ip || 'unknown';
}
