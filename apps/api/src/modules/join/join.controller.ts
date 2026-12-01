import {
  Body,
  Controller,
  createParamDecorator,
  Get,
  HttpCode,
  Injectable,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { Application, UploadTicket } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { JoinService, type ApplicantJwt } from './join.service';
import { SaveSchema, UploadSchema } from './join.schema';

@Injectable()
class ApplicantGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request & { applicant?: string }>();
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) throw new UnauthorizedException();
    try {
      const p = await this.jwt.verifyAsync<ApplicantJwt>(token);
      if (p.typ !== 'applicant') throw new Error();
      req.applicant = p.sub;
      return true;
    } catch {
      throw new UnauthorizedException('Войдите заново');
    }
  }
}

const Applicant = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<{ applicant: string }>().applicant);

/** Подключение заведения: вход по SMS и заявка по шагам */
@Controller('join')
export class JoinController {
  constructor(private readonly join: JoinService) {}

  @Post('auth/start')
  @HttpCode(200)
  start(@Body(new ZodPipe(z.object({ phone: z.string().max(30) }))) body: { phone: string }, @Req() req: Request) {
    return this.join.start(body.phone, req.ip ?? 'unknown');
  }

  @Post('auth/verify')
  @HttpCode(200)
  verify(
    @Body(new ZodPipe(z.object({ challengeId: z.string().uuid('Запросите код заново'), code: z.string().regex(/^\d{6}$/, 'Код — 6 цифр') })))
    body: { challengeId: string; code: string },
  ) {
    return this.join.verify(body.challengeId, body.code);
  }

  @Get('application')
  @UseGuards(ApplicantGuard)
  get(@Applicant() phone: string): Promise<Application> {
    return this.join.get(phone);
  }

  @Put('application')
  @UseGuards(ApplicantGuard)
  save(@Applicant() phone: string, @Body(new ZodPipe(SaveSchema)) body: z.infer<typeof SaveSchema>): Promise<Application> {
    return this.join.save(phone, body.step, body.data);
  }

  @Post('application/submit')
  @HttpCode(200)
  @UseGuards(ApplicantGuard)
  submit(@Applicant() phone: string): Promise<Application> {
    return this.join.submit(phone);
  }

  @Post('uploads')
  @UseGuards(ApplicantGuard)
  upload(@Applicant() phone: string, @Body(new ZodPipe(UploadSchema)) body: z.infer<typeof UploadSchema>): Promise<UploadTicket> {
    return this.join.upload(phone, body.kind, body.contentType, body.size);
  }
}

export { ApplicantGuard };
