import { Global, Module } from '@nestjs/common';
import { RateLimitService } from './rate-limit.service';
import { SmsService } from './sms.service';

@Global()
@Module({ providers: [RateLimitService, SmsService], exports: [RateLimitService, SmsService] })
export class CommonModule {}
