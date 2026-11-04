import { Module } from '@nestjs/common';
import { AiInteractionsService } from '../ai/ai-interactions.service';
import { AuthModule } from '../auth/auth.module';
import { EnrichmentService } from '../enrichment/enrichment.service';
import { LlmModule } from '../llm/llm.module';
import { OpportunitiesModule } from '../opportunities/opportunities.module';
import { SettingsModule } from '../settings/settings.module';
import { LeadsController } from './leads.controller';
import { PublicLeadsController } from './public-leads.controller';
import { LeadsService } from './leads.service';

@Module({
  imports: [AuthModule, LlmModule, SettingsModule, OpportunitiesModule],
  controllers: [LeadsController, PublicLeadsController],
  providers: [LeadsService, EnrichmentService, AiInteractionsService],
  exports: [LeadsService],
})
export class LeadsModule {}
