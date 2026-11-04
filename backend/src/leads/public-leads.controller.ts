import {
  Body,
  Controller,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiError } from '../common/api-error';
import { LeadsService } from './leads.service';

const DEFAULT_ORIGINS = 'http://localhost:3000,http://localhost:3002';

@Controller('public')
export class PublicLeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Post('leads')
  async capture(
    @Body() body: Record<string, unknown>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    assertOrigin(request.headers.origin);

    const result = await this.leads.publicCapture(
      body ?? {},
      clientIp(request),
    );

    if ('duplicate' in result) {
      response.status(200);
    }

    return result;
  }
}

function clientIp(request: Request): string {
  const header = request.headers['x-forwarded-for'];
  const forwarded = Array.isArray(header) ? header[0] : header;

  return (
    forwarded?.split(',')[0]?.trim() ||
    request.ip ||
    'unknown'
  );
}

function assertOrigin(origin: string | undefined): void {
  if (!origin) {
    return;
  }

  const allowed = (process.env.PUBLIC_CAPTURE_ORIGINS ?? DEFAULT_ORIGINS)
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (!allowed.includes(origin)) {
    throw new ApiError(403, 'forbidden', 'Origin not allowed');
  }
}
