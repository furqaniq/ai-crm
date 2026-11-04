import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PolicyModule } from '../policy/policy.module';
import { AiModelController } from './ai-model.controller';
import { AiModelService } from './ai-model.service';
import { AiCommandsController } from './ai-commands.controller';
import { AiCommandsService } from './ai-commands.service';

@Module({
  imports: [AuthModule, PolicyModule],
  controllers: [AiCommandsController, AiModelController],
  providers: [AiCommandsService, AiModelService],
  exports: [AiCommandsService, AiModelService],
})
export class AiModule {}
