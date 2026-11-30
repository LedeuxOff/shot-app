import { Card } from '@shot/ui';
import { PageHeader } from '@/layout/PageHeader';

export function PlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <span className="text-sm text-muted">Раздел в работе — макет есть на холсте «Shot — веб-кабинет заведения».</span>
      </Card>
    </>
  );
}
