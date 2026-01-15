// Типы данных схемы станции

export interface Park {
  id: number;
  name: string;
  type: string;
  bits: [number, number];
}

export interface Point {
  id: number;
  lat: number;
  lon: number;
  alt: number;
}

export interface Joint {
  id: number;
  pointId: number;
  xy: [number, number];
}

export interface Switch {
  id: number;
  name: string;
  parkId: number;
  type: 'обычная' | 'сбрасывающая';
  pointId: number;
  bits: [number, number];
  xy: [number, number];
}

export interface BlockUnit {
  id: number;
  name: string;
  parkId: number;
  type: string;
  maxspeed: string;
  bits: [number, number];
}

export type RailEndType = 'стык' | 'стрелка-ось' | 'стрелка-плюс' | 'стрелка-минус';

export interface Rail {
  id: number;
  length: number;
  srcType: RailEndType;
  srcId: number;
  dstType: RailEndType;
  dstId: number;
  buId: number;
  xy?: [number, number][];
  pointsId?: number[];
}

export interface Light {
  id: number;
  name: string;
  parkId: number;
  jointId: number;
  railId: number;
  type: 'маневровый' | 'поездной';
  bits: [number, number];
}

export interface StationData {
  parks: { items: Park[] };
  points: { items: Point[] };
  joints: { items: Joint[] };
  switches: { items: Switch[] };
  bu: { items: BlockUnit[] };
  rails: { items: Rail[] };
  lights: { items: Light[] };
}

// Индексированные данные для быстрого доступа
export interface IndexedData {
  joints: Map<number, Joint>;
  switches: Map<number, Switch>;
  rails: Rail[];
  lights: Map<number, Light>;
  parks: Map<number, Park>;
  bu: Map<number, BlockUnit>;
}
