export function PlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <h1 className="m-0 font-display text-[26px] font-bold">{title}</h1>
      <section className="rounded-[18px] border border-line bg-panel p-5 text-sm text-muted">Раздел в работе — макет есть на холсте «Shot — админ-панель».</section>
    </>
  );
}
