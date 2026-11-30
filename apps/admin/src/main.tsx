import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Badge, Button, Card } from '@shot/ui';
import './styles.css';

/** Каркас админки Shot (admin.shot-app.ru, только VPN). Экраны — по холсту «Shot — админ-панель». */
function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-5 p-8">
      <span className="flex items-center gap-3 font-display text-2xl font-bold">
        Shot <Badge tone="acc">admin</Badge>
      </span>
      <Card>
        <p className="m-0 text-sm text-muted">Каркас админ-панели. Дальше — вход с 2FA и раздел «Заявки заведений».</p>
        <Button className="self-start">Войти</Button>
      </Card>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
