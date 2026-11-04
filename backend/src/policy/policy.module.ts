import { Module } from '@nestjs/common';
import { PolicyGuard } from './policy.guard';

@Module({
  providers: [PolicyGuard],
  exports: [PolicyGuard],
})
export class PolicyModule {}
