import { Injectable, Logger } from '@nestjs/common';

/**
 * Отправка SMS. Пока провайдер не подключён — код пишется в лог API.
 * TODO: подключить провайдера (SMS.ru / SMSC / МТС Exolve) через очередь notifications.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger('SMS');

  async send(phone: string, text: string): Promise<void> {
    this.logger.log(`→ ${phone}: ${text}`);
  }
}
