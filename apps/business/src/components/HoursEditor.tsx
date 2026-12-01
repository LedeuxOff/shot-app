import { Toggle } from '@shot/ui';
import { WEEKDAYS, type DayHours } from '@shot/shared';

/** Часы работы по каждому дню недели: выходной/рабочий + время открытия и закрытия */
export function HoursEditor({ value, onChange }: { value: DayHours[]; onChange: (v: DayHours[]) => void }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-input">
      {value.map((h, i) => (
        <HoursRow key={i} day={WEEKDAYS[i]!} value={h} onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))} />
      ))}
    </div>
  );
}

function HoursRow({ day, value, onChange }: { day: string; value: DayHours; onChange: (v: DayHours) => void }) {
  // ширина по содержимому: браузер сам подгоняет поле времени под «18:00» и иконку
  const time =
    'h-9 w-auto shrink-0 rounded-lg border border-line bg-panel px-2.5 text-sm font-semibold tabular-nums text-text outline-none focus:border-acc-ink [&::-webkit-calendar-picker-indicator]:ml-1 [&::-webkit-calendar-picker-indicator]:cursor-pointer';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3.5 py-[11px] last:border-b-0">
      <Toggle checked={value.open} onChange={(open) => onChange({ ...value, open })} label={day} />
      <span className="flex-1 text-sm font-bold md:w-[130px] md:flex-none">{day}</span>
      {/* на узком экране время уходит на вторую строку, а не обрезается */}
      <span className="flex items-center justify-end gap-1.5 max-sm:w-full md:flex-1">
        {value.open ? (
          <>
            <input type="time" step={900} aria-label={`${day}: открытие`} value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} className={time} />
            <span className="text-muted">–</span>
            <input type="time" step={900} aria-label={`${day}: закрытие`} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} className={time} />
          </>
        ) : (
          <span className="text-sm font-semibold text-muted">Выходной</span>
        )}
      </span>
    </div>
  );
}
