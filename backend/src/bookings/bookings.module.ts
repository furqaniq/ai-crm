import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { AvailabilityService } from './availability.service';
import { PublicBookingsService } from './public-bookings.service';
import { BookingsController } from './bookings.controller';
import { PublicBookingsController } from './public-bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [AuthModule, SettingsModule],
  controllers: [BookingsController, PublicBookingsController],
  providers: [BookingsService, AvailabilityService, PublicBookingsService],
  exports: [BookingsService, AvailabilityService, PublicBookingsService],
})
export class BookingsModule {}
