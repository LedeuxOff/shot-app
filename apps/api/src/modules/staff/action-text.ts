/** Человекочитаемая строка журнала действий */
export function actionText(action: string, meta: unknown): string {
  const m = (meta ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof m[k] === 'string' ? (m[k] as string) : '');
  switch (action) {
    case 'auth.login':
      return 'Вход в кабинет';
    case 'gift.redeem':
      return `Погашение QR · ${s('item')}`;
    case 'menu.create':
      return `Новая позиция «${s('title')}»`;
    case 'menu.update':
      return `Правка позиции «${s('title')}»`;
    case 'menu.delete':
      return `Удаление позиции «${s('title')}»`;
    case 'staff.create':
      return `Доступ для ${s('name')}`;
    case 'staff.update':
      return `Правка сотрудника ${s('name')}`;
    case 'staff.reset':
      return `Сброс пароля: ${s('name')}`;
    case 'staff.disable':
      return `Доступ отключён: ${s('name')}`;
    case 'staff.enable':
      return `Доступ включён: ${s('name')}`;
    case 'venue.update':
      return 'Правка профиля заведения';
    case 'venue.photo.add':
      return 'Новое фото заведения';
    case 'venue.photo.remove':
      return 'Удаление фото заведения';
    default:
      return action;
  }
}
