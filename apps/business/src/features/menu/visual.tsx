import type { MenuCategory } from '@shot/shared';
import { cn } from '@shot/ui';
import { Icon, type IconName } from '@/components/Icon';

const ICON: Record<MenuCategory, IconName> = { cocktail: 'glass', shot: 'shot', soft: 'soft', wine: 'wine' };
const HUE: Record<MenuCategory, string> = {
  cocktail: 'bg-[linear-gradient(135deg,#FF6A2B,#7A3CFF)]',
  shot: 'bg-[linear-gradient(135deg,#D4FF3A,#1F7A3A)]',
  soft: 'bg-[linear-gradient(135deg,#36C5F0,#2B6BFF)]',
  wine: 'bg-[linear-gradient(135deg,#E0407B,#7A1F3D)]',
};

/** Пока нет загрузки фото — плашка с иконкой категории */
export function MenuThumb({ category, off, size = 'sm' }: { category: MenuCategory; off?: boolean; size?: 'sm' | 'lg' }) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center text-white',
        HUE[category],
        size === 'sm' ? 'size-11 rounded-xl' : 'h-[150px] w-full rounded-[14px]',
        off && 'opacity-50 grayscale',
      )}
    >
      <Icon name={ICON[category]} size={size === 'sm' ? 20 : 44} />
    </span>
  );
}
