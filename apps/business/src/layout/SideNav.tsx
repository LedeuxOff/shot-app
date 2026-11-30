import { NavLink } from 'react-router';
import { cn } from '@shot/ui';
import { NAV } from '@/app/nav';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';

export function SideNav({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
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
          aria-label={compact ? n.label : undefined}
          title={compact ? n.label : undefined}
          className={({ isActive }) =>
            cn(
              'flex h-11 items-center gap-3 rounded-xl text-sm font-semibold no-underline transition',
              compact ? 'justify-center' : 'px-3',
              isActive ? 'bg-acc-soft text-acc-ink' : 'text-muted hover:bg-panel-2 hover:text-text',
            )
          }
        >
          <Icon name={n.icon} className="shrink-0" />
          {!compact && <span>{n.label}</span>}
        </NavLink>
      ))}
    </nav>
  );
}
