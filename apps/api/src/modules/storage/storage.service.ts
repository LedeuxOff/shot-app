import { BadRequestException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CopyObjectCommand, CreateBucketCommand, HeadBucketCommand, HeadObjectCommand, PutBucketPolicyCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import type { UploadKind, UploadTicket } from '@shot/shared';
import { env } from '../../config/env';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' } as const;

/**
 * Файлы в S3 (локально MinIO, в проде Selectel).
 * Клиент грузит напрямую по подписанной ссылке — API не гоняет через себя мегабайты и не упирается в трафик.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger('Storage');
  private readonly s3 = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    // иначе SDK добавляет в подпись контрольную сумму, которую браузер при PUT не пришлёт → 403
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  });

  /** Локально создаём бакет с публичным чтением; в проде бакет заводится в Selectel (Terraform) */
  async onModuleInit() {
    if (env.NODE_ENV === 'production') return;
    const Bucket = env.S3_BUCKET;
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket }));
    } catch {
      try {
        await this.s3.send(new CreateBucketCommand({ Bucket }));
        await this.s3.send(
          new PutBucketPolicyCommand({
            Bucket,
            Policy: JSON.stringify({
              Version: '2012-10-17',
              Statement: [{ Effect: 'Allow', Principal: { AWS: ['*'] }, Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${Bucket}/*`] }],
            }),
          }),
        );
        this.logger.log(`Создан бакет ${Bucket}`);
      } catch (e) {
        this.logger.warn(`S3 недоступно (${env.S3_ENDPOINT}): ${(e as Error).message}. Загрузка файлов работать не будет.`);
      }
    }
  }

  /** prefix — владелец файла: venues/<id> или applications/<id> */
  async presign(prefix: string, kind: UploadKind, contentType: keyof typeof EXT, size: number): Promise<UploadTicket> {
    const key = `${prefix}/${kind}/${randomUUID()}.${EXT[contentType]}`;
    const uploadUrl = await getSignedUrl(
      this.s3,
      // тип и размер входят в подпись — загрузить другое по этой ссылке не выйдет.
      // Других заголовков в подписи быть не должно: браузер отправляет только Content-Type и Content-Length
      new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, ContentType: contentType, ContentLength: size }),
      { expiresIn: 600 },
    );
    return { key, uploadUrl, publicUrl: this.url(key) };
  }

  /** Перенос файла заявки в папку заведения после одобрения */
  async copy(from: string, to: string): Promise<void> {
    await this.s3.send(new CopyObjectCommand({ Bucket: env.S3_BUCKET, CopySource: `${env.S3_BUCKET}/${from}`, Key: to }));
  }

  url(key: string): string;
  url(key: string | null | undefined): string | null;
  url(key: string | null | undefined): string | null {
    return key ? `${env.S3_PUBLIC_URL}/${key}` : null;
  }

  /** Ключ того же владельца и нужного типа, и файл действительно загружен */
  async assertUploaded(prefix: string, kind: UploadKind, key: string): Promise<void> {
    if (!key.startsWith(`${prefix}/${kind}/`)) throw new BadRequestException('Файл не найден — загрузите его заново');
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    } catch {
      throw new BadRequestException('Файл не загрузился — попробуйте ещё раз');
    }
  }
}
