import { useEffect, useRef, useState } from 'react';
import QrScanner from 'qr-scanner';
import { Button } from '@shot/ui';
import { Icon } from '@/components/Icon';

/** Сканер QR камерой устройства. Работает по HTTPS и на localhost. */
export default function QrScannerDialog({ onResult, onClose }: { onResult: (data: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!video.current) return;
    const scanner = new QrScanner(
      video.current,
      (result: QrScanner.ScanResult) => {
        scanner.stop();
        onResult(result.data);
      },
      { returnDetailedScanResult: true, highlightScanRegion: true, highlightCodeOutline: true, preferredCamera: 'environment' },
    );
    scanner.start().catch(() => setError('Нет доступа к камере. Разрешите доступ в настройках браузера или введите код вручную.'));
    return () => scanner.destroy();
  }, [onResult]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 md:p-6" role="dialog" aria-modal="true" aria-label="Сканирование QR">
      <div className="flex h-full w-full flex-col gap-4 bg-panel p-4 md:h-auto md:max-w-[520px] md:rounded-[22px] md:border md:border-line md:p-5">
        <div className="flex items-center gap-3">
          <h2 className="m-0 flex-1 font-display text-[17px] font-medium">Наведите камеру на QR гостя</h2>
          <button type="button" aria-label="Закрыть" onClick={onClose} className="flex size-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-panel">
            <Icon name="close" />
          </button>
        </div>
        <div className="relative flex-1 overflow-hidden rounded-2xl bg-black md:aspect-square md:flex-none">
          <video ref={video} className="size-full object-cover" muted playsInline />
          {error && <p className="absolute inset-x-4 top-1/2 m-0 -translate-y-1/2 text-center text-sm text-white">{error}</p>}
        </div>
        <Button variant="ghost" size="lg" block onClick={onClose}>
          Ввести код вручную
        </Button>
      </div>
    </div>
  );
}
