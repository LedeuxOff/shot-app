export function Logo({ withText = true }: { withText?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-acc font-display text-base font-bold text-on-acc">S</span>
      {withText && (
        <span className="font-display text-lg font-bold">
          Shot <span className="rounded-md bg-acc-soft px-1.5 py-0.5 font-sans text-xs font-extrabold text-acc-ink">admin</span>
        </span>
      )}
    </span>
  );
}
