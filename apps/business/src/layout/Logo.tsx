export function Logo({ withText = true }: { withText?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/logo.png" alt="" width={36} height={36} className="size-9 shrink-0 rounded-[11px] object-cover" />
      {withText && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-lg font-bold leading-tight">Shot</span>
          <span className="mt-0.5 font-sans text-xs font-bold text-muted">бизнес</span>
        </span>
      )}
    </span>
  );
}
