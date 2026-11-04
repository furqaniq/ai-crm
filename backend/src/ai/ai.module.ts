import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiCommandsController } from './ai-commands.controller';
import { AiCommandsService } from './ai-commands.service';

@Module({
  imports: [AuthModule],
  controllers: [AiCommandsController],
  providers: [AiCommandsService],
  exports: [AiCommandsService],
})
export class AiModule {}
