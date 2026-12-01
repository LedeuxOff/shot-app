import { Field, type FieldProps } from '@shot/ui';

/** 10 цифр номера без кода страны */
const nationalDigits = (raw: string) => {
  let d = raw.replace(/\D/g, '');
  if (raw.trim().startsWith('+7')) d = d.slice(1); // наш префикс +7
  if (d.length === 11 && /^[78]/.test(d)) d = d.slice(1); // вставили номер целиком: 8 999… или 7 999…
  return d.slice(0, 10);
};

/** «9998887766» → «+7 (999) 888-77-66», по мере ввода */
export function formatPhone(digits: string): string {
  const d = digits.slice(0, 10);
  if (!d) return '';
  let out = `+7 (${d.slice(0, 3)}`;
  if (d.length >= 3) out += ')';
  if (d.length > 3) out += ` ${d.slice(3, 6)}`;
  if (d.length > 6) out += `-${d.slice(6, 8)}`;
  if (d.length > 8) out += `-${d.slice(8, 10)}`;
  return out;
}

/** Из сохранённого значения в любом виде («+79998887766», «8 999…») — в маску */
export const toPhoneMask = (value: string | null | undefined) => (value ? formatPhone(nationalDigits(value)) : '');

export const isPhoneComplete = (value: string) => value.replace(/\D/g, '').length === 11;

/** Поле телефона с маской +7 (999) 888-77-66. value/onChange — уже в маске */
export function PhoneField({ value, onChange, ...rest }: Omit<FieldProps, 'value' | 'onChange'> & { value: string; onChange: (masked: string) => void }) {
  return (
    <Field
      {...rest}
      type="tel"
      inputMode="tel"
      autoComplete={rest.autoComplete ?? 'tel'}
      placeholder={rest.placeholder ?? '+7 (999) 888-77-66'}
      value={value}
      onChange={(e) => {
        const next = e.target.value;
        const prevDigits = value.replace(/\D/g, '').slice(1);
        let digits = nationalDigits(next);
        // стёрли скобку, пробел или дефис — значит, хотели стереть цифру перед ними
        if (next.length < value.length && digits === prevDigits) digits = digits.slice(0, -1);
        onChange(formatPhone(digits));
      }}
      onFocus={(e) => {
        if (!value) onChange('+7 (');
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        if (value === '+7 (' || value === '+7') onChange('');
        rest.onBlur?.(e);
      }}
    />
  );
}
