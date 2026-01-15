import { loadStationData, indexData } from './data-loader';
import { SchemeRenderer } from './renderer';

async function main() {
  const container = document.getElementById('app');
  if (!container) {
    throw new Error('Container #app not found');
  }

  // Загружаем данные
  console.log('Загрузка данных...');
  const data = await loadStationData('/новый 75.json');
  console.log('Данные загружены:', {
    joints: data.joints.items.length,
    switches: data.switches.items.length,
    rails: data.rails.items.length,
    lights: data.lights.items.length,
  });

  // Индексируем для быстрого доступа
  const indexed = indexData(data);

  // Инициализируем рендерер
  const renderer = new SchemeRenderer();
  await renderer.init(container);

  // Рендерим схему
  console.log('Рендеринг схемы...');
  renderer.render(indexed);
  renderer.centerView();

  // Инициализируем поиск
  renderer.setupSearch();

  console.log('Готово! Используйте мышь для навигации (drag + scroll)');
}

main().catch(console.error);
