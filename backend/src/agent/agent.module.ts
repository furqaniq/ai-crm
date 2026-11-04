import { Module } from '@nestjs/common';
import { AiInteractionsService } from '../ai/ai-interactions.service';
import { AuthModule } from '../auth/auth.module';
import { LeadsModule } from '../leads/leads.module';
import { LlmModule } from '../llm/llm.module';
import { OpportunitiesModule } from '../opportunities/opportunities.module';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';
import { AgentToolsService } from './agent-tools';

@Module({
  imports: [AuthModule, LeadsModule, LlmModule, OpportunitiesModule],
  controllers: [AgentController],
  providers: [AgentService, AgentToolsService, AiInteractionsService],
})
export class AgentModule {}
