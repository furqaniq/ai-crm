import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { PolicyGuard, RequirePolicy } from '../policy/policy.guard';
import { PipelinesService } from './pipelines.service';

@Controller('pipelines')
@UseGuards(AuthGuard, PolicyGuard)
export class PipelinesController {
  constructor(private readonly pipelines: PipelinesService) {}

  @Get()
  @RequirePolicy('read', 'pipeline')
  list(@Query() query: Record<string, unknown>) {
    return this.pipelines.list(query ?? {});
  }

  @Get(':id')
  @RequirePolicy('read', 'pipeline')
  detail(@Param('id') id: string) {
    return this.pipelines.detail(id);
  }

  @Post()
  @RequirePolicy('create', 'pipeline')
  create(@Body() body: Record<string, unknown>) {
    return this.pipelines.create(body ?? {});
  }

  @Patch(':id')
  @RequirePolicy('update', 'pipeline')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.pipelines.update(id, body ?? {});
  }

  @Delete(':id')
  @RequirePolicy('delete', 'pipeline')
  remove(@Param('id') id: string) {
    return this.pipelines.remove(id);
  }

  @Post(':id/stages')
  @RequirePolicy('update', 'pipeline')
  addStage(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.pipelines.addStage(id, body ?? {});
  }

  @Put(':id/stages/order')
  @RequirePolicy('update', 'pipeline')
  reorderStages(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.pipelines.reorderStages(id, body ?? {});
  }

  @Patch(':id/stages/:stageId')
  @RequirePolicy('update', 'pipeline')
  updateStage(
    @Param('id') id: string,
    @Param('stageId') stageId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.pipelines.updateStage(id, stageId, body ?? {});
  }
}
