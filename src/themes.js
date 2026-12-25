// How each hole looks: light, land and trees. Skies stay pale so the dark text over them reads.
const base = {
  sky: ['#8fc0d8', '#f3e6cc'], glow: '#fff6dd', cloud: '#ffffff', hills: ['#8fb0ad', '#5c8574'],
  ground: ['#86a86a', '#557f45'], fairway: ['#7db45b', '#8ac167'], green: ['#a3d777', '#aede83'], sand: ['#c9ac72', '#efdcae'],
  water: ['#2f7391', '#a8d3dd'], leaves: ['#2f5b45', '#3a6b4a', '#4a7a4c'], trees: ['pine', 'round'],
};

export const THEMES = {
  morning: { ...base, sky: ['#9cc4d6', '#fbdcb8'], glow: '#fff0c9', hills: ['#a9b6b0', '#5f8877'] },
  mist: {
    ...base, sky: ['#b9d3d6', '#eef0e2'], cloud: '#f8faf5', hills: ['#b7c9c6', '#8aa9a1'], ground: ['#93b089', '#4f7c50'], fairway: ['#74ad62', '#80b96d'],
    green: ['#98d07c', '#a4d988'], water: ['#3c7f8c', '#d5e8e2'], leaves: ['#3b6a58', '#4a7a62', '#5f8d68'], trees: ['round', 'poplar'],
  },
  evening: {
    ...base, sky: ['#9db4d0', '#ffcf9f'], glow: '#ffe3a8', cloud: '#ffe9d2', hills: ['#b59aa0', '#72726f'], ground: ['#9da463', '#5f7a3e'], fairway: ['#8db255', '#9bbd60'],
    green: ['#b3d671', '#bedd7d'], water: ['#4a7391', '#ffd9ae'], leaves: ['#3c5c3e', '#55703f', '#6c7f42'], trees: ['round', 'pine'],
  },
  autumn: {
    ...base, sky: ['#96bcd2', '#f5e4c4'], hills: ['#b9a58c', '#8d7a55'], ground: ['#a8a665', '#6f8042'], leaves: ['#b8602b', '#d08a32', '#8a7a35'], trees: ['round', 'poplar'],
  },
  links: {
    ...base, sky: ['#a5c6d8', '#eef0e6'], hills: ['#9fbcc4', '#a7ad7f'], ground: ['#c0b878', '#8f9552'], fairway: ['#94b45c', '#a0be68'],
    green: ['#a5d272', '#b0da7f'], sand: ['#c4aa78', '#f3e4bd'], leaves: ['#6e7d3e', '#7f8a45', '#5f7340'], trees: ['bush', 'bush'],
  },
  pines: {
    ...base, sky: ['#86b5cc', '#e6ebd9'], hills: ['#7f9fa0', '#3f6658'], ground: ['#76996a', '#456f45'], fairway: ['#6faa58', '#7bb664'],
    leaves: ['#234c3c', '#2d5a46', '#386650'], trees: ['pine', 'pine'],
  },
};
const names = Object.keys(THEMES);

export const themeFor = (hole) => THEMES[hole.theme] ?? THEMES[names[hole.seed % names.length]];

/** Mixes two #rrggbb colours: 0 is all a, 1 is all b. */
export function mix(a, b, k) {
  const part = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
}
