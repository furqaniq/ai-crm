import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { Actor, Role } from '../policy/policy';
import { AgentProposalsService } from './agent-proposals.service';
import { AgentService } from './agent.service';

type AuthedRequest = Request & { user: AuthUser };

@Controller('agent')
@UseGuards(AuthGuard)
export class AgentController {
  constructor(
    private readonly agent: AgentService,
    private readonly proposals: AgentProposalsService,
  ) {}

  @Post('proposals/:id/confirm')
  @HttpCode(200)
  confirmProposal(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
  ) {
    return this.proposals.confirm(actor(request), id);
  }

  @Post('proposals/:id/dismiss')
  @HttpCode(200)
  dismissProposal(
    @Req() request: AuthedRequest,
    @Param('id') id: string,
  ) {
    return this.proposals.dismiss(actor(request), id);
  }

  @Post('chat')
  async chat(
    @Req() request: AuthedRequest,
    @Res() response: Response,
    @Body() body: Record<string, unknown>,
  ) {
    const parsed = await this.agent.parseRequest(actor(request), body ?? {});

    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');
    response.flushHeaders();

    const send = (event: string, data: Record<string, unknown>) => {
      if (response.writableEnded) {
        return;
      }

      response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await this.agent.stream(actor(request), parsed, send);
    } catch {
      send('error', {
        code: 'agent_error',
        message: 'The agent could not finish this request. Please try again.',
        interaction_id: null,
      });
    } finally {
      if (!response.writableEnded) {
        response.end();
      }
    }
  }
}

function actor(request: AuthedRequest): Actor {
  return { id: request.user.id, role: request.user.role as Role };
}
