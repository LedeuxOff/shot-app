import { useEffect, useRef, useState } from 'react';

export interface LatLng {
  lat: number;
  lng: number;
}

/** Переменные Vite приложения, в котором собирается пакет */
const env = ((import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>;

const MOSCOW: LatLng = { lat: 55.7558, lng: 37.6173 };
const KEY = env.VITE_YANDEX_MAPS_KEY;

/* Минимальные типы Яндекс Карт API 2.1, которые нам нужны */
interface YMap {
  setCenter(c: [number, number], zoom?: number): void;
  getZoom(): number;
  geoObjects: { add(o: unknown): void };
  events: { add(e: string, cb: (ev: { get(k: 'coords'): [number, number] }) => void): void };
  destroy(): void;
}
interface YPlacemark {
  geometry: { setCoordinates(c: [number, number]): void; getCoordinates(): [number, number] };
  events: { add(e: string, cb: () => void): void };
  options: { set(k: string, v: unknown): void };
}
interface YMaps {
  ready(): Promise<void>;
  Map: new (el: HTMLElement, state: object, options?: object) => YMap;
  Placemark: new (c: [number, number], props: object, options: object) => YPlacemark;
}
declare global {
  interface Window {
    ymaps?: YMaps;
  }
}

let loading: Promise<YMaps> | null = null;

/** Скрипт Яндекс Карт грузим один раз и только когда карта понадобилась */
function loadYmaps(): Promise<YMaps> {
  if (!KEY) return Promise.reject(new Error('no-key'));
  loading ??= new Promise<YMaps>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(KEY)}&lang=ru_RU`;
    s.async = true;
    s.onload = () => window.ymaps!.ready().then(() => resolve(window.ymaps!), reject);
    s.onerror = () => ((loading = null), reject(new Error('load')));
    document.head.append(s);
  });
  return loading;
}

const round = (n: number) => Number(n.toFixed(6));

/** Карта Яндекса с перетаскиваемой меткой входа. onPick — точку поставили руками (клик или перетаскивание) */
export default function MapPicker({ value, onPick }: { value: LatLng | null; onPick: (v: LatLng) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<YMap | null>(null);
  const mark = useRef<YPlacemark | null>(null);
  const changed = useRef(onPick);
  changed.current = onPick;
  const [error, setError] = useState<string | null>(KEY ? null : 'no-key');

  useEffect(() => {
    let alive = true;
    loadYmaps()
      .then((ymaps) => {
        if (!alive || !box.current) return;
        const start = value ?? MOSCOW;
        const m = new ymaps.Map(box.current, { center: [start.lat, start.lng], zoom: value ? 17 : 11, controls: ['zoomControl'] }, { suppressMapOpenBlock: true });
        const p = new ymaps.Placemark([start.lat, start.lng], {}, { draggable: true, preset: 'islands#dotIcon', iconColor: '#7AA300', visible: Boolean(value) });
        const set = (c: [number, number]) => {
          p.geometry.setCoordinates(c);
          p.options.set('visible', true);
          changed.current({ lat: round(c[0]), lng: round(c[1]) });
        };
        p.events.add('dragend', () => set(p.geometry.getCoordinates()));
        m.events.add('click', (e) => set(e.get('coords')));
        m.geoObjects.add(p);
        map.current = m;
        mark.current = p;
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
      map.current?.destroy();
      map.current = null;
    };
    // карта создаётся один раз, дальше точку двигаем через эффект ниже
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // точку нашли по адресу — переносим метку и камеру
  useEffect(() => {
    if (!value || !map.current || !mark.current) return;
    mark.current.geometry.setCoordinates([value.lat, value.lng]);
    mark.current.options.set('visible', true);
    map.current.setCenter([value.lat, value.lng], Math.max(map.current.getZoom(), 17));
  }, [value]);

  if (error) {
    return (
      <div className="flex h-[170px] items-center justify-center rounded-[14px] border border-dashed border-line bg-input px-6 text-center text-xs leading-[1.45] text-muted md:h-[220px]">
        {error === 'no-key'
          ? 'Карта не подключена: добавьте VITE_YANDEX_MAPS_KEY в .env. Пока точку входа проверит модератор.'
          : 'Не удалось загрузить карту — проверьте интернет и обновите страницу.'}
      </div>
    );
  }
  return <div ref={box} className="h-[170px] w-full overflow-hidden rounded-[14px] border border-line md:h-[220px]" />;
}

export const mapsEnabled = Boolean(KEY);

/* Геокодер — через наш API: ключ HTTP Геокодера хранится только на сервере */
const API = env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

async function geo(path: string): Promise<{ lat: number; lng: number; address: string } | null> {
  const res = await fetch(`${API}/geo/${path}`).catch(() => null);
  if (!res?.ok) {
    console.warn('[maps] geocoder', res?.status, await res?.text().catch(() => ''));
    return null;
  }
  return (await res.json().catch(() => null)) as { lat: number; lng: number; address: string } | null;
}

/** Адрес → координаты */
export async function geocode(address: string): Promise<LatLng | null> {
  const p = await geo(`search?${new URLSearchParams({ q: address })}`);
  return p ? { lat: round(p.lat), lng: round(p.lng) } : null;
}

/** Координаты → адрес дома (без «Россия, ») */
export async function reverseGeocode(ll: LatLng): Promise<string | null> {
  return (await geo(`reverse?lat=${ll.lat}&lng=${ll.lng}`))?.address ?? null;
}
