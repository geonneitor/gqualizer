import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAudioStore } from '../../../store/useAudioStore';
import { THEMES } from '../themes/themeRegistry';

/**
 * ThemeSwitcher — floating thumbnail row in the VOID tab.
 *
 * A horizontal row of 64×40 static-preview thumbnails. The active theme
 * has a 1px accent border + a faint glow. Click → setActiveVisualizer(id).
 *
 * The previews are STATIC — generated once at mount, not live mini-
 * visualizers. This keeps the switcher cheap and matches the contemplative
 * tone of VOID (the live canvas behind it is the actual preview).
 *
 * Switching theme triggers a 400ms fade-cross-dissolve on the background
 * canvas (the underlying visualizer remounts on `key={activeId}` with
 * a CSS opacity transition).
 */

function ThemePreview({ theme }) {
  const ref = useRef(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);

    if (theme.id === 'thermal') {
      // JET-colormap preview: hot white/orange center → cold blue/dark edges
      // + faint orbital ring hints matching the new 3-band physics
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.6);
      g.addColorStop(0,    'rgba(255, 255, 210, 0.90)');
      g.addColorStop(0.15, 'rgba(255, 160,  40, 0.82)');
      g.addColorStop(0.32, 'rgba(255,  80,   0, 0.65)');
      g.addColorStop(0.52, 'rgba(  0, 220, 220, 0.48)');
      g.addColorStop(0.72, 'rgba(  0,  50, 200, 0.30)');
      g.addColorStop(1.0,  'rgba(  0,   0,  40, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Faint orbital rings (inner=yellow, mid=cyan, outer=blue)
      ctx.globalCompositeOperation = 'screen';
      for (const [r, color] of [
        [8,  'rgba(255, 200, 50,  0.55)'],
        [14, 'rgba(  0, 200, 255, 0.30)'],
        [20, 'rgba(  0,  50, 200, 0.18)'],
      ]) {
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth   = 0.7;
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    } else if (theme.id === 'bio') {
      // Render a tendril-still. Three flowing curves through the canvas.
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, 'rgba(2, 26, 20, 1)');
      bg.addColorStop(1, 'rgba(4, 40, 30, 1)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        const off = k * 0.7;
        ctx.moveTo(-4, h * (0.3 + off * 0.2));
        for (let x = 0; x <= w; x += 2) {
          const y = h * (0.4 + Math.sin(x * 0.04 + k * 1.5) * 0.12 + off * 0.15);
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = k === 0 ? 'rgba(108, 255, 182, 0.85)'
                       : k === 1 ? 'rgba(77, 255, 210, 0.65)'
                                 : 'rgba(200, 255, 77, 0.45)';
        ctx.lineWidth = k === 0 ? 1.6 : k === 1 ? 1.2 : 0.8;
        ctx.stroke();
      }
      // A small bright node where two tendrils meet
      const nx = w * 0.55, ny = h * 0.45;
      const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, 6);
      ng.addColorStop(0, 'rgba(200, 255, 77, 0.95)');
      ng.addColorStop(1, 'rgba(200, 255, 77, 0)');
      ctx.fillStyle = ng;
      ctx.fillRect(0, 0, w, h);
    } else if (theme.id === 'corona') {
      // Hourglass-nebula preview: deep space with concentric elliptical rings
      // Outer rings are taller than wide (lobe shape), inner are disk-shaped.
      ctx.fillStyle = '#000008';
      ctx.fillRect(0, 0, w, h);
      const cxP = w * 0.5, cyP = h * 0.5;
      ctx.globalCompositeOperation = 'screen';
      // Ring defs: [rx, aspectRatio, hue, sat%, lit%, lineWidth]
      const ringDefs = [
        [26, 1.65,  5, 100, 28, 1.0],
        [20, 1.45, 14, 100, 40, 0.9],
        [14, 1.10, 30, 100, 54, 0.8],
        [ 9, 0.80, 48,  96, 68, 0.8],
        [ 5, 0.60, 168, 82, 65, 0.7],
        [ 2, 0.50, 180, 70, 78, 0.7],
      ];
      for (const [rx, ar, h, s, l, lw] of ringDefs) {
        ctx.save();
        ctx.translate(cxP, cyP);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, rx * ar, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${h}, ${s}%, ${l}%, 0.82)`;
        ctx.lineWidth   = lw;
        ctx.shadowBlur  = lw * 3;
        ctx.shadowColor = `hsla(${h}, ${s}%, ${l}%, 0.5)`;
        ctx.stroke();
        ctx.restore();
      }
      ctx.shadowBlur = 0;
      // Central white-hot core
      ctx.beginPath();
      ctx.arc(cxP, cyP, 2, 0, Math.PI * 2);
      ctx.fillStyle   = 'rgba(255, 255, 255, 0.95)';
      ctx.shadowBlur  = 5;
      ctx.shadowColor = 'rgba(100, 230, 255, 0.8)';
      ctx.fill();
      ctx.shadowBlur  = 0;
      ctx.globalCompositeOperation = 'source-over';
    }
  }, [theme.id]);

  return <canvas ref={ref} width={64} height={40} className="block rounded-sm w-12 h-auto md:w-[64px]" />;
}

export default function ThemeSwitcher() {
  const activeId = useAudioStore((s) => s.activeVisualizer);
  const setActive = useAudioStore((s) => s.setActiveVisualizer);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.5, delay: 0.3, ease: 'easeOut' }}
      className="absolute top-24 right-4 md:bottom-6 md:top-auto md:right-auto md:left-1/2 md:-translate-x-1/2 z-40 flex flex-col md:flex-row items-center gap-3 md:gap-2 glass-l2 px-2 py-3 md:px-3 md:py-2 rounded-[32px] md:rounded-full"
    >
      <span className="hidden md:inline font-mono text-[8px] text-(--color-dim)/60 uppercase tracking-widest pr-2 select-none">
        Theme
      </span>
      {THEMES.map((t) => {
        const isActive = t.id === activeId;
        return (
          <button
            key={t.id}
            onClick={() => setActive(t.id)}
            className="relative group cursor-pointer rounded-md p-0.5 transition-all duration-300"
            style={{
              border: isActive
                ? '1px solid var(--theme-accent)'
                : '1px solid rgba(255,255,255,0.06)',
              boxShadow: isActive
                ? `0 0 12px var(--theme-accent), inset 0 0 8px rgba(0,0,0,0.5)`
                : 'none',
              opacity: isActive ? 1 : 0.55,
            }}
            aria-label={`Switch to ${t.label} theme`}
            title={t.label}
          >
            <ThemePreview theme={t} />
            <span
              className="absolute -bottom-4 left-1/2 -translate-x-1/2 font-mono text-[7px] uppercase tracking-widest whitespace-nowrap transition-opacity duration-300 pointer-events-none"
              style={{ opacity: isActive ? 0.7 : 0, color: 'var(--theme-accent)' }}
            >
              {t.label}
            </span>
          </button>
        );
      })}
    </motion.div>
  );
}

/**
 * CrossDissolve — a tiny wrapper used by AppShell to fade between the
 * outgoing and incoming visualizer when the theme changes. 400ms ease.
 */
export function CrossDissolve({ children, themeId }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={themeId}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.4, ease: 'easeInOut' }}
        className="absolute inset-0"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
