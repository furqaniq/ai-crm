import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { Actor, Role } from '../policy/policy';
import { EnrichmentService } from '../enrichment/enrichment.service';
import { LeadsService } from './leads.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('leads')
@UseGuards(AuthGuard)
export class LeadsController {
  constructor(
    private readonly leads: LeadsService,
    private readonly enrichment: EnrichmentService,
  ) {}

  @Get('owners')
  owners(@Req() request: AuthedRequest) {
    return this.leads.owners(actor(request));
  }

  @Get()
  list(
    @Req() request: AuthedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.leads.list(actor(request), query ?? {});
  }

  @Post()
  async create(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.leads.create(actor(request), body ?? {});

    if ('duplicate' in result) {
      response.status(200);
    }

    return result;
  }

  @Post('capture')
  async capture(
    @Req() request: AuthedRequest,
    @Body() body: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.leads.capture(actor(request), body ?? {});

    if ('duplicate' in result) {
      response.status(200);
    }

    return result;
  }

  @Get(':id')
  detail(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.leads.detail(actor(request), id);
  }

  @Patch(':id')
  update(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.leads.update(actor(request), id, body ?? {});
  }

  @Post(':id/convert')
  convert(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.leads.convert(actor(request), id);
  }

  @Post(':id/enrich')
  @HttpCode(200)
  enrich(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.enrichment.suggest(
      request.user.id,
      request.user.role,
      id,
    );
  }

  @Post(':id/enrich/accept')
  @HttpCode(200)
  acceptEnrichment(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.enrichment.accept(
      request.user.id,
      request.user.role,
      id,
      body ?? {},
    );
  }

  @Post(':id/score')
  @HttpCode(200)
  score(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.leads.score(actor(request), id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.leads.archive(actor(request), id);
  }

  @Delete(':id')
  remove(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.leads.remove(actor(request), id);
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
