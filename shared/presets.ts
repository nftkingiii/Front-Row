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

/** The looks in the sample show, and the ones a designer can load to try the studio. */
export const SAMPLE_LOOKS: { id: PresetId; name: string; price: string }[] = [
  { id: 'wrap', name: 'Woven wrap dress', price: '₦85,000' },
  { id: 'tailor', name: 'Sculpted blazer, wide trousers', price: '₦120,000' },
  { id: 'fringe', name: 'Fringe column gown', price: '₦150,000' },
  { id: 'print', name: 'Printed crop top and maxi skirt', price: '₦70,000' },
  { id: 'adire', name: 'Adire camp shirt, linen trousers', price: '₦55,000' },
  { id: 'kaftan', name: 'Emerald senator kaftan', price: '₦95,000' },
  { id: 'suit', name: 'Double-breasted brown suit', price: '₦180,000' },
];

export const isPreset = (x: unknown): x is PresetId =>
  typeof x === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, x);

export const POSES: { id: Exclude<Pose, 'back'>; label: string }[] = [
  { id: 'front', label: 'Standing' },
  { id: 'walk', label: 'Walking' },
  { id: 'turn', label: 'Posing' },
];

export const presetImage = (id: PresetId, pose: Pose) => `/samples/${id}-${pose}.jpg`;
export const houseModelImage = (who: HouseModel) => (who === 'him' ? '/samples/model-him.jpg' : '/samples/model.jpg');
