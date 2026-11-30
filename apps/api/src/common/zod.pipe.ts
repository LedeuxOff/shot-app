import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Валидация тела запроса zod-схемой. Первая ошибка уходит клиенту как текст. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T, z.ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new BadRequestException(result.error.issues[0]?.message ?? 'Некорректные данные');
    return result.data;
  }
}
