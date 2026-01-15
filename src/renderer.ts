import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { IndexedData, Rail, Switch, Light, BlockUnit } from './types';
import { getPointCoords } from './data-loader';

// Цвета по типам
const COLORS = {
  rail: 0x4a90d9,
  background: 0x1a1a2e,

  // Стрелки
  switchNormal: 0xffa500,      // обычная - оранжевый
  switchDerail: 0x9b59b6,      // сбрасывающая - фиолетовый

  // Светофоры
  lightManeuver: 0x4a90d9,     // маневровый - синий
  lightTrain: 0x00ff00,        // поездной - зелёный

  // Названия путей
  trackLabel: 0xffff00,        // жёлтый

  // Текст
  textWhite: 0xffffff,
};

// Цвета парков
const PARK_COLORS: Record<number, number> = {
  1: 0x8b0000,   // А - тёмно-красный
  2: 0x006400,   // С - тёмно-зелёный
  3: 0x00008b,   // В - тёмно-синий
  4: 0x8b8b00,   // П - тёмно-жёлтый
  5: 0x8b4500,   // Б - тёмно-оранжевый
  6: 0x4b0082,   // О - индиго
  7: 0x2f4f4f,   // Д - тёмно-серый
  8: 0x800080,   // Г - пурпурный
  9: 0x008080,   // 17 - бирюзовый
  10: 0x556b2f,  // 18 - оливковый
  11: 0x483d8b,  // НГ - тёмно-синий slate
  12: 0x8b008b,  // ЧГ - тёмно-магента
  13: 0x2e8b57,  // НТП - морской зелёный
  14: 0x8b4513,  // СТП - коричневый
};

// Экспорт для легенды
export const LEGEND_ITEMS = [
  { color: '#4a90d9', label: 'Рельсы' },
  { color: '#ffa500', label: 'Стрелка обычная' },
  { color: '#9b59b6', label: 'Стрелка сбрасывающая' },
  { color: '#4a90d9', label: 'Светофор маневровый' },
  { color: '#00ff00', label: 'Светофор поездной' },
  { color: '#ffff00', label: 'Название пути' },
];

export class SchemeRenderer {
  private app: Application;
  private mainContainer: Container;
  private parksContainer: Container;
  private railsContainer: Container;
  private switchesContainer: Container;
  private lightsContainer: Container;
  private labelsContainer: Container;
  private trackLabelsContainer: Container;

  private indexed: IndexedData | null = null;
  private railsByBuId: Map<number, Rail[]> = new Map();
  private isDragging = false;
  private lastPos = { x: 0, y: 0 };
  private scale = 0.1;
  private minScale = 0.02;
  private maxScale = 2;

  // Анимация стрелок
  private switchMarkers: { text: Text; isLeft: boolean; nextToggle: number }[] = [];

  // Анимация светофоров
  private lightMarkers: { graphic: Graphics; baseColor: number; nextToggle: number }[] = [];

  // Tooltip
  private tooltip: HTMLDivElement | null = null;

  constructor() {
    this.app = new Application();
    this.mainContainer = new Container();
    this.parksContainer = new Container();
    this.railsContainer = new Container();
    this.switchesContainer = new Container();
    this.lightsContainer = new Container();
    this.labelsContainer = new Container();
    this.trackLabelsContainer = new Container();
  }

  async init(container: HTMLElement): Promise<void> {
    await this.app.init({
      background: COLORS.background,
      resizeTo: container,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    });

    container.appendChild(this.app.canvas);

    // Структура контейнеров (порядок = z-index)
    this.mainContainer.addChild(this.parksContainer);
    this.mainContainer.addChild(this.railsContainer);
    this.mainContainer.addChild(this.trackLabelsContainer);
    this.mainContainer.addChild(this.switchesContainer);
    this.mainContainer.addChild(this.lightsContainer);
    this.mainContainer.addChild(this.labelsContainer);
    this.app.stage.addChild(this.mainContainer);

    // Начальная позиция и масштаб (X и Y инвертированы)
    this.mainContainer.scale.set(-this.scale, -this.scale);
    this.mainContainer.position.set(this.app.screen.width - 100, this.app.screen.height / 2);

    this.setupInteraction();
    this.startSwitchAnimation();
    this.startLightAnimation();
    this.createTooltip(container);
  }

  private createTooltip(container: HTMLElement): void {
    this.tooltip = document.createElement('div');
    this.tooltip.style.cssText = `
      position: fixed;
      background: rgba(0, 0, 0, 0.9);
      color: #fff;
      padding: 8px 12px;
      border-radius: 6px;
      font-family: Arial, sans-serif;
      font-size: 13px;
      pointer-events: none;
      z-index: 2000;
      display: none;
      max-width: 250px;
      border: 1px solid #555;
    `;
    container.appendChild(this.tooltip);
  }

  private showTooltip(x: number, y: number, content: string): void {
    if (!this.tooltip) return;
    this.tooltip.innerHTML = content;
    this.tooltip.style.display = 'block';
    this.tooltip.style.left = `${x + 15}px`;
    this.tooltip.style.top = `${y + 15}px`;
  }

  private hideTooltip(): void {
    if (!this.tooltip) return;
    this.tooltip.style.display = 'none';
  }

  private setupInteraction(): void {
    const canvas = this.app.canvas;

    // Pan
    canvas.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.lastPos = { x: e.clientX, y: e.clientY };
      canvas.style.cursor = 'grabbing';
    });

    canvas.addEventListener('mousemove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPos.x;
      const dy = e.clientY - this.lastPos.y;
      this.mainContainer.position.x += dx;
      this.mainContainer.position.y += dy;
      this.lastPos = { x: e.clientX, y: e.clientY };
    });

    canvas.addEventListener('mouseup', () => {
      this.isDragging = false;
      canvas.style.cursor = 'grab';
    });

    canvas.addEventListener('mouseleave', () => {
      this.isDragging = false;
      canvas.style.cursor = 'default';
    });

    // Zoom
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newScale = Math.min(this.maxScale, Math.max(this.minScale, this.scale * delta));

      // Zoom к позиции курсора (X и Y инвертированы)
      const mouseX = e.clientX;
      const mouseY = e.clientY;
      const worldPos = {
        x: (mouseX - this.mainContainer.position.x) / -this.scale,
        y: (mouseY - this.mainContainer.position.y) / -this.scale,
      };

      this.scale = newScale;
      this.mainContainer.scale.set(-this.scale, -this.scale);

      this.mainContainer.position.x = mouseX - worldPos.x * -this.scale;
      this.mainContainer.position.y = mouseY - worldPos.y * -this.scale;
    });

    canvas.style.cursor = 'grab';
  }

  render(indexed: IndexedData): void {
    this.indexed = indexed;

    // Индексируем rails по buId
    this.railsByBuId.clear();
    for (const rail of indexed.rails) {
      if (rail.buId) {
        const arr = this.railsByBuId.get(rail.buId) || [];
        arr.push(rail);
        this.railsByBuId.set(rail.buId, arr);
      }
    }

    this.parksContainer.removeChildren();
    this.railsContainer.removeChildren();
    this.trackLabelsContainer.removeChildren();
    this.switchesContainer.removeChildren();
    this.lightsContainer.removeChildren();
    this.labelsContainer.removeChildren();
    this.switchMarkers = [];
    this.lightMarkers = [];

    this.renderParkBounds();
    this.renderRails();
    this.renderTrackLabels();
    this.renderSwitches();
    this.renderLights();
  }

  // Вычисление выпуклой оболочки (Graham scan)
  private convexHull(points: [number, number][]): [number, number][] {
    if (points.length < 3) return points;

    // Убираем дубликаты
    const unique = points.filter((p, i, arr) =>
      arr.findIndex(q => q[0] === p[0] && q[1] === p[1]) === i
    );
    if (unique.length < 3) return unique;

    // Находим точку с минимальным Y (и минимальным X при равенстве)
    let start = 0;
    for (let i = 1; i < unique.length; i++) {
      if (unique[i][1] < unique[start][1] ||
          (unique[i][1] === unique[start][1] && unique[i][0] < unique[start][0])) {
        start = i;
      }
    }
    [unique[0], unique[start]] = [unique[start], unique[0]];

    const pivot = unique[0];

    // Сортируем по полярному углу
    const sorted = unique.slice(1).sort((a, b) => {
      const angleA = Math.atan2(a[1] - pivot[1], a[0] - pivot[0]);
      const angleB = Math.atan2(b[1] - pivot[1], b[0] - pivot[0]);
      if (angleA !== angleB) return angleA - angleB;
      // При равных углах - по расстоянию
      const distA = (a[0] - pivot[0]) ** 2 + (a[1] - pivot[1]) ** 2;
      const distB = (b[0] - pivot[0]) ** 2 + (b[1] - pivot[1]) ** 2;
      return distA - distB;
    });

    // Cross product для определения поворота
    const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
      (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

    const hull: [number, number][] = [pivot];
    for (const point of sorted) {
      while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) {
        hull.pop();
      }
      hull.push(point);
    }

    return hull;
  }

  // Расширение выпуклой оболочки на padding
  private expandHull(hull: [number, number][], padding: number): [number, number][] {
    if (hull.length < 3) return hull;

    // Вычисляем центроид
    const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
    const cy = hull.reduce((s, p) => s + p[1], 0) / hull.length;

    // Расширяем каждую точку от центра
    return hull.map(([x, y]) => {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist === 0) return [x, y] as [number, number];
      const scale = (dist + padding) / dist;
      return [cx + dx * scale, cy + dy * scale] as [number, number];
    });
  }

  private renderParkBounds(): void {
    if (!this.indexed) return;

    // Собираем координаты по паркам
    const parkCoords = new Map<number, [number, number][]>();

    // Из switches
    for (const sw of this.indexed.switches.values()) {
      const coords = parkCoords.get(sw.parkId) || [];
      coords.push(sw.xy);
      parkCoords.set(sw.parkId, coords);
    }

    // Из lights (через joints)
    for (const light of this.indexed.lights.values()) {
      const joint = this.indexed.joints.get(light.jointId);
      if (joint) {
        const coords = parkCoords.get(light.parkId) || [];
        coords.push(joint.xy);
        parkCoords.set(light.parkId, coords);
      }
    }

    // Рисуем границы для каждого парка
    for (const [parkId, coords] of parkCoords) {
      if (coords.length < 3) continue;

      const park = this.indexed.parks.get(parkId);
      const color = PARK_COLORS[parkId] || 0x333333;

      // Строим выпуклую оболочку и расширяем
      const hull = this.convexHull(coords);
      const expanded = this.expandHull(hull, 100);

      if (expanded.length < 3) continue;

      // Рисуем полигон
      const graphics = new Graphics();
      graphics.moveTo(expanded[0][0], expanded[0][1]);
      for (let i = 1; i < expanded.length; i++) {
        graphics.lineTo(expanded[i][0], expanded[i][1]);
      }
      graphics.closePath();
      graphics.fill({ color, alpha: 0.15 });
      graphics.stroke({ width: 3, color, alpha: 0.5 });
      this.parksContainer.addChild(graphics);

      // Подпись парка (в центре)
      if (park) {
        const cx = expanded.reduce((s, p) => s + p[0], 0) / expanded.length;
        const cy = expanded.reduce((s, p) => s + p[1], 0) / expanded.length;

        const textStyle = new TextStyle({
          fontSize: 120,
          fill: color,
          fontFamily: 'Arial',
          fontWeight: 'bold',
        });
        const label = new Text({ text: park.name, style: textStyle });
        label.anchor.set(0.5, 0.5);
        label.position.set(cx, cy);
        label.scale.set(-1, -1); // Компенсация инверсии X и Y
        label.alpha = 0.5;
        this.parksContainer.addChild(label);
      }
    }
  }

  private renderRails(): void {
    if (!this.indexed) return;

    const graphics = new Graphics();

    for (const rail of this.indexed.rails) {
      this.drawRail(graphics, rail);
    }

    this.railsContainer.addChild(graphics);
  }

  private drawRail(graphics: Graphics, rail: Rail): void {
    if (!this.indexed) return;

    const srcCoords = getPointCoords(this.indexed, rail.srcType, rail.srcId);
    const dstCoords = getPointCoords(this.indexed, rail.dstType, rail.dstId);

    if (!srcCoords || !dstCoords) return;

    graphics.moveTo(srcCoords[0], srcCoords[1]);

    // Если есть промежуточные точки - рисуем через них
    if (rail.xy && rail.xy.length > 0) {
      for (const point of rail.xy) {
        graphics.lineTo(point[0], point[1]);
      }
    }

    graphics.lineTo(dstCoords[0], dstCoords[1]);
    graphics.stroke({ width: 2, color: COLORS.rail });
  }

  private renderTrackLabels(): void {
    if (!this.indexed) return;

    const textStyle = new TextStyle({
      fontSize: 40,
      fill: COLORS.trackLabel,
      fontFamily: 'Arial',
      fontWeight: 'bold',
    });

    // Только bu с type="путь"
    for (const bu of this.indexed.bu.values()) {
      if (bu.type !== 'путь') continue;
      this.drawTrackLabel(bu, textStyle);
    }
  }

  private drawTrackLabel(bu: BlockUnit, textStyle: TextStyle): void {
    if (!this.indexed) return;

    const rails = this.railsByBuId.get(bu.id);
    if (!rails || rails.length === 0) return;

    // Собираем все координаты точек этого пути
    const coords: [number, number][] = [];

    for (const rail of rails) {
      const srcCoords = getPointCoords(this.indexed, rail.srcType, rail.srcId);
      const dstCoords = getPointCoords(this.indexed, rail.dstType, rail.dstId);

      if (srcCoords) coords.push(srcCoords);
      if (dstCoords) coords.push(dstCoords);

      // Промежуточные точки
      if (rail.xy) {
        for (const pt of rail.xy) {
          coords.push(pt);
        }
      }
    }

    if (coords.length === 0) return;

    // Вычисляем центр
    const centerX = coords.reduce((sum, c) => sum + c[0], 0) / coords.length;
    const centerY = coords.reduce((sum, c) => sum + c[1], 0) / coords.length;

    // Подпись названия пути
    const label = new Text({ text: bu.name, style: textStyle });
    label.anchor.set(0.5, 0.5);
    label.position.set(centerX, centerY);
    label.scale.set(-1, -1); // Компенсация инверсии X и Y
    this.trackLabelsContainer.addChild(label);
  }

  private renderSwitches(): void {
    if (!this.indexed) return;

    for (const sw of this.indexed.switches.values()) {
      this.drawSwitch(sw);
    }
  }

  private drawSwitch(sw: Switch): void {
    const [x, y] = sw.xy;

    // Цвет по типу стрелки
    const color = sw.type === 'сбрасывающая' ? COLORS.switchDerail : COLORS.switchNormal;

    // Маркер стрелки (символ)
    const markerStyle = new TextStyle({
      fontSize: 32,
      fill: color,
      fontFamily: 'Arial',
    });
    const isLeft = Math.random() > 0.5; // Начальное направление рандомное
    const marker = new Text({ text: isLeft ? '⇠' : '⇢', style: markerStyle });
    marker.anchor.set(0.5, 0.5);
    marker.position.set(x, y);
    marker.scale.set(-1, -1); // Компенсация инверсии X и Y
    marker.eventMode = 'static';
    marker.cursor = 'pointer';

    // Tooltip для стрелки
    const tooltipContent = `<b>Стрелка ${sw.name}</b><br>Тип: ${sw.type}<br>Парк: ${this.indexed?.parks.get(sw.parkId)?.name || sw.parkId}`;
    marker.on('pointerover', (e) => this.showTooltip(e.globalX, e.globalY, tooltipContent));
    marker.on('pointermove', (e) => this.showTooltip(e.globalX, e.globalY, tooltipContent));
    marker.on('pointerout', () => this.hideTooltip());

    this.switchesContainer.addChild(marker);

    // Сохраняем для анимации с рандомным временем
    this.switchMarkers.push({
      text: marker,
      isLeft,
      nextToggle: performance.now() + Math.random() * 5000,
    });

    // Подпись с цветом по типу
    const textStyle = new TextStyle({
      fontSize: 28,
      fill: color,
      fontFamily: 'Arial',
      fontWeight: 'bold',
    });
    const label = new Text({ text: sw.name, style: textStyle });
    label.anchor.set(0.5, -0.8); // Изменён anchor из-за инверсии
    label.position.set(x, y);
    label.scale.set(-1, -1); // Компенсация инверсии X и Y
    this.labelsContainer.addChild(label);
  }

  private startSwitchAnimation(): void {
    const animate = (timestamp: number) => {
      for (const sw of this.switchMarkers) {
        if (timestamp >= sw.nextToggle) {
          // Переключаем направление
          sw.isLeft = !sw.isLeft;
          sw.text.text = sw.isLeft ? '⇠' : '⇢';

          // Следующее переключение через случайный интервал (3 - 10 сек)
          sw.nextToggle = timestamp + 3000 + Math.random() * 7000;
        }
      }
      requestAnimationFrame(animate);
    };

    requestAnimationFrame(animate);
  }

  private renderLights(): void {
    if (!this.indexed) return;

    for (const light of this.indexed.lights.values()) {
      this.drawLight(light);
    }
  }

  private drawLight(light: Light): void {
    if (!this.indexed) return;

    const joint = this.indexed.joints.get(light.jointId);
    if (!joint) return;

    const [x, y] = joint.xy;
    const color = light.type === 'маневровый' ? COLORS.lightManeuver : COLORS.lightTrain;

    // Маркер светофора (круг)
    const marker = new Graphics();
    marker.circle(0, 0, 6);
    marker.fill(color);
    marker.position.set(x, y);
    marker.eventMode = 'static';
    marker.cursor = 'pointer';

    // Tooltip для светофора
    const tooltipContent = `<b>Светофор ${light.name}</b><br>Тип: ${light.type}<br>Парк: ${this.indexed?.parks.get(light.parkId)?.name || light.parkId}`;
    marker.on('pointerover', (e) => this.showTooltip(e.globalX, e.globalY, tooltipContent));
    marker.on('pointermove', (e) => this.showTooltip(e.globalX, e.globalY, tooltipContent));
    marker.on('pointerout', () => this.hideTooltip());

    this.lightsContainer.addChild(marker);

    // Сохраняем для анимации с рандомным временем старта
    this.lightMarkers.push({
      graphic: marker,
      baseColor: color,
      nextToggle: performance.now() + Math.random() * 3000,
    });

    // Подпись с цветом по типу
    const textStyle = new TextStyle({
      fontSize: 22,
      fill: color,
      fontFamily: 'Arial',
    });
    const label = new Text({ text: light.name, style: textStyle });
    label.anchor.set(0.5, -1.5); // Изменён anchor из-за инверсии
    label.position.set(x, y);
    label.scale.set(-1, -1); // Компенсация инверсии X и Y
    this.labelsContainer.addChild(label);
  }

  private startLightAnimation(): void {
    const animate = (timestamp: number) => {
      for (const light of this.lightMarkers) {
        if (timestamp >= light.nextToggle) {
          // Переключаем состояние (яркий / тусклый)
          const isOn = Math.random() > 0.3; // 70% времени горит

          light.graphic.clear();
          light.graphic.circle(0, 0, 6);

          if (isOn) {
            light.graphic.fill(light.baseColor);
          } else {
            // Тусклый цвет (затемнённый)
            light.graphic.fill({ color: light.baseColor, alpha: 0.3 });
          }

          // Следующее переключение через случайный интервал (0.5 - 3 сек)
          light.nextToggle = timestamp + 500 + Math.random() * 2500;
        }
      }
      requestAnimationFrame(animate);
    };

    requestAnimationFrame(animate);
  }

  centerView(): void {
    // Центрируем на середине схемы (с учётом инверсии X и Y)
    const centerX = 12000;
    const centerY = 500;

    this.mainContainer.position.set(
      this.app.screen.width / 2 + centerX * this.scale,
      this.app.screen.height / 2 + centerY * this.scale
    );
  }

  // Поиск
  getSearchItems(): SearchItem[] {
    if (!this.indexed) return [];

    const items: SearchItem[] = [];

    // Стрелки
    for (const sw of this.indexed.switches.values()) {
      items.push({
        type: 'switch',
        name: sw.name,
        label: `Стрелка ${sw.name}`,
        x: sw.xy[0],
        y: sw.xy[1],
      });
    }

    // Светофоры
    for (const light of this.indexed.lights.values()) {
      const joint = this.indexed.joints.get(light.jointId);
      if (joint) {
        items.push({
          type: 'light',
          name: light.name,
          label: `Светофор ${light.name}`,
          x: joint.xy[0],
          y: joint.xy[1],
        });
      }
    }

    // Пути
    for (const bu of this.indexed.bu.values()) {
      if (bu.type !== 'путь') continue;
      const rails = this.railsByBuId.get(bu.id);
      if (!rails || rails.length === 0) continue;

      const coords: [number, number][] = [];
      for (const rail of rails) {
        const src = getPointCoords(this.indexed, rail.srcType, rail.srcId);
        const dst = getPointCoords(this.indexed, rail.dstType, rail.dstId);
        if (src) coords.push(src);
        if (dst) coords.push(dst);
      }

      if (coords.length > 0) {
        const cx = coords.reduce((s, c) => s + c[0], 0) / coords.length;
        const cy = coords.reduce((s, c) => s + c[1], 0) / coords.length;
        items.push({
          type: 'track',
          name: bu.name,
          label: `Путь ${bu.name}`,
          x: cx,
          y: cy,
        });
      }
    }

    return items;
  }

  focusOn(x: number, y: number, targetScale = 0.5): void {
    // Анимированный переход к точке (X и Y инвертированы)
    const startX = this.mainContainer.position.x;
    const startY = this.mainContainer.position.y;
    const startScale = this.scale;

    const targetX = this.app.screen.width / 2 + x * targetScale; // + из-за инверсии X
    const targetY = this.app.screen.height / 2 + y * targetScale; // + из-за инверсии Y

    const duration = 500;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Easing function (ease-out)
      const ease = 1 - Math.pow(1 - progress, 3);

      this.scale = startScale + (targetScale - startScale) * ease;
      this.mainContainer.scale.set(-this.scale, -this.scale);

      this.mainContainer.position.x = startX + (targetX - startX) * ease;
      this.mainContainer.position.y = startY + (targetY - startY) * ease;

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }

  setupSearch(): void {
    const input = document.getElementById('search-input') as HTMLInputElement;
    const results = document.getElementById('search-results');
    if (!input || !results) return;

    const items = this.getSearchItems();

    input.addEventListener('input', () => {
      const query = input.value.toLowerCase().trim();

      if (query.length < 1) {
        results.classList.remove('active');
        results.innerHTML = '';
        return;
      }

      const matches = items
        .filter(item => item.name.toLowerCase().includes(query) || item.label.toLowerCase().includes(query))
        .slice(0, 20);

      if (matches.length === 0) {
        results.classList.remove('active');
        results.innerHTML = '';
        return;
      }

      results.innerHTML = matches.map(item => `
        <div class="search-item" data-x="${item.x}" data-y="${item.y}">
          <span class="search-item-type ${item.type}">${item.type === 'switch' ? 'Стр' : item.type === 'light' ? 'Свт' : 'Путь'}</span>
          <span class="search-item-name">${item.name}</span>
        </div>
      `).join('');

      results.classList.add('active');
    });

    results.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest('.search-item') as HTMLElement;
      if (!item) return;

      const x = parseFloat(item.dataset.x || '0');
      const y = parseFloat(item.dataset.y || '0');

      this.focusOn(x, y);

      input.value = '';
      results.classList.remove('active');
      results.innerHTML = '';
    });

    // Закрытие при клике вне
    document.addEventListener('click', (e) => {
      if (!input.contains(e.target as Node) && !results.contains(e.target as Node)) {
        results.classList.remove('active');
      }
    });
  }
}

export interface SearchItem {
  type: 'switch' | 'light' | 'track';
  name: string;
  label: string;
  x: number;
  y: number;
}
