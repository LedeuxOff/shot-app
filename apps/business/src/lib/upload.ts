import { UPLOAD_MAX_BYTES, UPLOAD_TYPES, type UploadKind, type UploadRequest, type UploadTicket } from '@shot/shared';
import { ApiError, post } from './api';

/** Загрузка картинки: берём у API подписанную ссылку и кладём файл напрямую в хранилище */
export async function uploadImage(kind: UploadKind, file: File): Promise<UploadTicket> {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) throw new ApiError(400, 'Подойдут JPG, PNG или WebP');
  if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(400, `Файл больше ${UPLOAD_MAX_BYTES / 1024 / 1024} МБ`);

  const ticket = await post<UploadTicket>('/org/uploads', {
    kind,
    contentType: file.type as UploadRequest['contentType'],
    size: file.size,
  } satisfies UploadRequest);

  const res = await fetch(ticket.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }).catch(() => null);
  if (!res?.ok) throw new ApiError(res?.status ?? 0, `Не удалось загрузить файл${res ? ` (${res.status})` : ''}`);
  return ticket;
}

/** Скрытый input[type=file] по клику на кнопку */
export function pickFile(accept = UPLOAD_TYPES.join(',')): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}
