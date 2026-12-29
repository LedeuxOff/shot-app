import { NavLink } from 'react-router';
import { cn } from '@shot/ui';
import { NAV } from '@/app/nav';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';

type Variant = 'wide' | 'compact' | 'drawer';

const item: Record<Variant, string> = {
  wide: 'h-11 gap-3 px-3 text-sm',
  compact: 'h-11 justify-center text-sm',
  drawer: 'h-[46px] gap-3.5 px-3 text-[15px]',
};

export function SideNav({ variant = 'wide', onNavigate }: { variant?: Variant; onNavigate?: () => void }) {
  const { can } = useSession();
  const items = NAV.filter((n) => !n.permission || can(n.permission));
  return (
    <nav aria-label="Разделы кабинета" className="flex flex-col gap-0.5">
      {items.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/'}
          onClick={onNavigate}
          aria-label={variant === 'compact' ? n.label : undefined}
          title={variant === 'compact' ? n.label : undefined}
          className={({ isActive }) =>
            cn(
              'flex items-center rounded-xl font-semibold no-underline transition',
              item[variant],
              isActive
                ? 'bg-acc-soft text-acc-ink'
                : variant === 'drawer'
                  ? 'text-text hover:bg-panel-2'
                  : 'text-muted hover:bg-panel-2 hover:text-text',
            )
          }
        >
          <Icon name={n.icon} className="shrink-0" />
          {variant !== 'compact' && <span className="flex-1">{n.label}</span>}
          {variant !== 'compact' && n.isNew && <span className="rounded-md bg-acc px-1.5 py-0.5 text-[10px] font-extrabold text-on-acc">новое</span>}
        </NavLink>
      ))}
    </nav>
  );
}
