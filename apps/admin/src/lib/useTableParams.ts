import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Вкладка, поиск, страница и размер — в адресе: «Назад» из карточки возвращает на ту же страницу,
 * ссылку на выборку можно отправить коллеге.
 */
export function useTableParams<T extends string>(tabs: readonly T[], defaultTab: T) {
  const [params, setParams] = useSearchParams();
  const tab = (tabs.includes(params.get('tab') as T) ? params.get('tab') : defaultTab) as T;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const size = Number(params.get('size')) || 30;
  const [q, setQ] = useState(params.get('q') ?? '');

  const update = (patch: Record<string, string | number | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === '' || (k === 'page' && v === 1) || (k === 'size' && v === 30) || (k === 'tab' && v === defaultTab)) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );

  // Поиск — с паузой, чтобы не дёргать API на каждую букву
  useEffect(() => {
    const t = setTimeout(() => {
      const query = q.trim().length >= 2 ? q.trim() : '';
      if (query !== (params.get('q') ?? '')) update({ q: query, page: 1 });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return {
    tab,
    page,
    size,
    query: params.get('q') ?? '',
    q,
    setQ,
    setTab: (t: T) => update({ tab: t, page: 1 }),
    setPage: (p: number) => update({ page: p }),
    setSize: (s: number) => update({ size: s, page: 1 }),
  };
}
