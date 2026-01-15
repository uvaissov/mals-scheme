import type { StationData, IndexedData, Joint, Switch, Light, Park, BlockUnit } from './types';

export async function loadStationData(url: string): Promise<StationData> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load station data: ${response.statusText}`);
  }
  return response.json();
}

export function indexData(data: StationData): IndexedData {
  const joints = new Map<number, Joint>();
  for (const joint of data.joints.items) {
    joints.set(joint.id, joint);
  }

  const switches = new Map<number, Switch>();
  for (const sw of data.switches.items) {
    switches.set(sw.id, sw);
  }

  const lights = new Map<number, Light>();
  for (const light of data.lights.items) {
    lights.set(light.id, light);
  }

  const parks = new Map<number, Park>();
  for (const park of data.parks.items) {
    parks.set(park.id, park);
  }

  const bu = new Map<number, BlockUnit>();
  for (const unit of data.bu.items) {
    bu.set(unit.id, unit);
  }

  return {
    joints,
    switches,
    rails: data.rails.items,
    lights,
    parks,
    bu,
  };
}

// Получить координаты точки по типу и id
export function getPointCoords(
  indexed: IndexedData,
  type: string,
  id: number
): [number, number] | null {
  if (type === 'стык') {
    const joint = indexed.joints.get(id);
    return joint ? joint.xy : null;
  }

  // Для стрелок (ось, плюс, минус) - берём координаты стрелки
  if (type.startsWith('стрелка')) {
    const sw = indexed.switches.get(id);
    return sw ? sw.xy : null;
  }

  return null;
}
