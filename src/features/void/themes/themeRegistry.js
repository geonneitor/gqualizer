import ThermalVisualizer from '../visualizers/ThermalVisualizer';
import BioTendrils from '../visualizers/BioTendrils';
import BioDust from '../visualizers/BioDust';
import CoronaVisualizer from '../visualizers/CoronaVisualizer';

/**
 * Visualizer theme registry.
 *
 * Each theme owns: its core visualizer, an optional ambient layer,
 * a post-FX config, and its palette. Themes are independent worlds.
 * Order in this array is display order in the switcher.
 *
 * Thermal is intentionally first and is the default. Users who never
 * touch the switcher get exactly the experience they had before.
 */
export const THEMES = [
  {
    id: 'thermal',
    label: 'THERMAL',
    Visualizer: ThermalVisualizer,
    AmbientLayer: null,
    postFx: {
      vignette: 0.22,
      chromatic: 0.0,
    },
  },
  {
    id: 'bio',
    label: 'BIOLUMINESCENCE',
    Visualizer: BioTendrils,
    AmbientLayer: BioDust,
    postFx: {
      vignette: 0.35,
      chromatic: 0.15,
    },
  },
  {
    id: 'corona',
    label: 'CORONA',
    Visualizer: CoronaVisualizer,
    AmbientLayer: null,
    postFx: {
      vignette: 0.55,
      chromatic: 0.10,
    },
  },
];

export function getActiveTheme(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
