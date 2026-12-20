// Sample looks that come with ready-made photos of our house models (made with Figma AI).
// A house model wearing one of these shows the photos below instead of spending a try-on.
export type HouseModel = 'her' | 'him';
export type Pose = 'front' | 'walk' | 'turn' | 'back';

export const PRESETS = {
  wrap: 'her',
  tailor: 'her',
  fringe: 'her',
  print: 'her',
  adire: 'him',
  kaftan: 'him',
  suit: 'him',
} as const satisfies Record<string, HouseModel>;

export type PresetId = keyof typeof PRESETS;

export const isPreset = (x: unknown): x is PresetId =>
  typeof x === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, x);

export const POSES: { id: Exclude<Pose, 'back'>; label: string }[] = [
  { id: 'front', label: 'Standing' },
  { id: 'walk', label: 'Walking' },
  { id: 'turn', label: 'Posing' },
];

export const presetImage = (id: PresetId, pose: Pose) => `/samples/${id}-${pose}.jpg`;
export const houseModelImage = (who: HouseModel) => (who === 'him' ? '/samples/model-him.jpg' : '/samples/model.jpg');
