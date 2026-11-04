import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module';
import { AiModule } from '../ai/ai.module';
import { AiInteractionsService } from '../ai/ai-interactions.service';
import { AuthModule } from '../auth/auth.module';
import { BookingsModule } from '../bookings/bookings.module';
import { LeadsModule } from '../leads/leads.module';
import { LlmModule } from '../llm/llm.module';
import { OpportunitiesModule } from '../opportunities/opportunities.module';
import { SettingsModule } from '../settings/settings.module';
import { AgentController } from './agent.controller';
import { AgentProposalsService } from './agent-proposals.service';
import { AgentService } from './agent.service';
import { AgentToolsService } from './agent-tools';
import { CronService } from './cron.service';

@Module({
  imports: [
    ActivitiesModule,
    AiModule,
    AuthModule,
    BookingsModule,
    LeadsModule,
    LlmModule,
    OpportunitiesModule,
    SettingsModule,
  ],
  controllers: [AgentController],
  providers: [
    AgentService,
    AgentToolsService,
    AgentProposalsService,
    AiInteractionsService,
    CronService,
  ],
})
export class AgentModule {}
