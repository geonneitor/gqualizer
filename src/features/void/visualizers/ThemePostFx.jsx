import React from 'react';
import { useAudioStore } from '../../../store/useAudioStore';
import { getActiveTheme } from '../themes/themeRegistry';

/**
 * ThemePostFx — per-theme post-processing overlay (vignette + chromatic
 * aberration). Reads the active theme's `postFx` config from the registry.
 *
 * - Vignette: radial darkening, opacity = theme.postFx.vignette.
 * - Chromatic aberration: subtle RGB channel offset via SVG feOffset, opacity
 *   = theme.postFx.chromatic. Thermal is 0. Bio has a small amount (0.15) for
 *   a wet-lens feel.
 *
 * The chromatic filter is defined once in a hidden SVG. The overlay divs
 * point to it via filter URLs and inline opacity.
 */
export default function ThemePostFx() {
  const activeId = useAudioStore((s) => s.activeVisualizer);
  const theme = getActiveTheme(activeId);
  const { vignette, chromatic } = theme.postFx;

  // If both are zero, skip rendering entirely — saves a layer.
  if (vignette === 0 && chromatic === 0) return null;

  return (
    <>
      {/* Hidden SVG defining the chromatic-aberration filter (one-time cost) */}
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden>
        <defs>
          <filter id="theme-chromatic" colorInterpolationFilters="sRGB">
            <feOffset in="SourceGraphic" dx="-1.4" dy="0" result="r" />
            <feColorMatrix in="r" type="matrix"
              values="1 0 0 0 0
                      0 0 0 0 0
                      0 0 0 0 0
                      0 0 0 1 0" result="rc" />
            <feOffset in="SourceGraphic" dx="1.4" dy="0" result="b" />
            <feColorMatrix in="b" type="matrix"
              values="0 0 0 0 0
                      0 0 0 0 0
                      0 1 0 0 0
                      0 0 0 1 0" result="bc" />
            <feBlend in="rc" in2="bc" mode="screen" />
          </filter>
        </defs>
      </svg>

      {/* Chromatic aberration overlay — soft tint that wraps the visualizer */}
      {chromatic > 0 && (
        <div
          className="fixed inset-0 pointer-events-none z-15 hidden md:block"
          style={{
            filter: 'url(#theme-chromatic)',
            opacity: chromatic,
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* Vignette — radial darkening on the edges */}
      {vignette > 0 && (
        <div
          className="fixed inset-0 pointer-events-none z-15"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,0.7) 100%)',
            opacity: vignette,
            mixBlendMode: 'multiply',
          }}
        />
      )}
    </>
  );
}
