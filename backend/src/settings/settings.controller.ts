import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { PolicyGuard, RequirePolicy } from '../policy/policy.guard';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @UseGuards(AuthGuard, PolicyGuard)
  @RequirePolicy('read', 'settings')
  async get() {
    return { settings: await this.settings.get() };
  }

  @Put()
  @UseGuards(AuthGuard, PolicyGuard)
  @RequirePolicy('update', 'settings')
  async update(@Body() body: Record<string, unknown>) {
    return { settings: await this.settings.update(body ?? {}) };
  }
}
