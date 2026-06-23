/**
 * expansionBus.js — A tiny event bus for the VOID's "memorable moment".
 *
 * The detector (`useExpansionEvent`) publishes a pulse; the visual layers
 * (`SkyLayers`, `ExpansionWave`) subscribe via this module-level state.
 *
 * Why a module-level ref instead of Zustand? SkyLayers updates uniforms
 * inside a useFrame loop; triggering a React re-render per pulse would be
 * wasteful. A plain ref is the right shape for "read on every frame".
 */

const pulseRef = { current: { startTime: 0, hue: 0, intensity: 0 } };

export const publishExpansion = (evt, now) => {
  const hueByType = { sub: 0.0, treble: 0.55, temperature: 0.85 };
  const intensityByType = { sub: 1.2, treble: 1.0, temperature: 1.4 };
  pulseRef.current = {
    startTime: now,
    hue: hueByType[evt.type] ?? 0.0,
    intensity: intensityByType[evt.type] ?? 1.0,
  };
};

export const readExpansion = () => pulseRef.current;
