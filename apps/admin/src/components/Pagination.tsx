import { cn } from '@shot/ui';
import { PAGE_SIZES } from '@shot/shared';

/** 1 … 4 5 [6] 7 8 … 20 */
function pagesAround(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | '…')[] = [1];
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  if (from > 2) out.push('…');
  for (let p = from; p <= to; p++) out.push(p);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

/** Низ таблицы: сколько показано, страницы, размер страницы */
export function Pagination({ page, size, total, onPage, onSize }: { page: number; size: number; total: number; onPage: (p: number) => void; onSize: (s: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (!total) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const btn = 'flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-[10px] border px-2.5 text-[13px] font-bold tabular-nums disabled:cursor-default disabled:opacity-40';

  return (
    <nav aria-label="Страницы" className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
      <span className="text-[13px] text-muted tabular-nums">
        {from.toLocaleString('ru-RU')}–{to.toLocaleString('ru-RU')} из {total.toLocaleString('ru-RU')}
      </span>
      <span className="flex-1" />
      {pages > 1 && (
        <span className="flex items-center gap-1">
          <button type="button" aria-label="Предыдущая страница" disabled={page <= 1} onClick={() => onPage(page - 1)} className={cn(btn, 'border-line hover:bg-panel-2')}>
            ←
          </button>
          {pagesAround(page, pages).map((p, i) =>
            p === '…' ? (
              <span key={`e${i}`} className="px-1 text-muted">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                aria-current={p === page ? 'page' : undefined}
                onClick={() => onPage(p)}
                className={cn(btn, p === page ? 'border-text bg-text text-bg' : 'border-line hover:bg-panel-2')}
              >
                {p}
              </button>
            ),
          )}
          <button type="button" aria-label="Следующая страница" disabled={page >= pages} onClick={() => onPage(page + 1)} className={cn(btn, 'border-line hover:bg-panel-2')}>
            →
          </button>
        </span>
      )}
      <label className="flex items-center gap-2 text-[13px] text-muted">
        По
        <select value={size} onChange={(e) => onSize(Number(e.target.value))} className="h-9 cursor-pointer rounded-[10px] border border-line bg-input px-2 text-[13px] font-bold text-text outline-none focus:border-acc-ink">
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
