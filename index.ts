import { run } from './api/bootstrap';

run().catch((error) => {
  console.error('Ошибка запуска', error instanceof Error ? error.name : 'unknown');
  process.exit(1);
});
