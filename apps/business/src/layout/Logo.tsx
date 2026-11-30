export function Logo({ withText = true }: { withText?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-acc font-display text-base font-bold text-on-acc">
        S
      </span>
      {withText && (
        <span className="font-display text-lg font-bold">
          Shot <span className="font-sans text-xs font-bold text-muted">бизнес</span>
        </span>
      )}
    </span>
  );
}
