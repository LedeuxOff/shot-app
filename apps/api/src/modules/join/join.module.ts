import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { ApplicantGuard, JoinController } from './join.controller';
import { JoinService } from './join.service';

@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET })],
  controllers: [JoinController],
  providers: [JoinService, ApplicantGuard],
  exports: [JoinService],
})
export class JoinModule {}
