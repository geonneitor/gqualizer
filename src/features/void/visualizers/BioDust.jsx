import React, { useEffect, useRef } from 'react';
import { useAudioStore } from '../../../store/useAudioStore';

/**
 * BioDust — atmospheric ambient layer for the BIOLUMINESCENCE theme.
 *
 * 120 dust motes drifting on a slow flow field, additive blend, very low
 * alpha. Sits between the BioTendrils canvas and the UI. No audio reactivity
 * — atmosphere, not rhythm. Costs almost nothing per frame.
 *
 * Performance: pre-rasterized brush stamps replace per-frame gradient creation
 * (was 120 × createRadialGradient() calls = 7 200 allocations/sec at 60 fps).
 */

// Pre-rasterize the bio-dust brush once (same soft radial gradient, done once)
function makeDustBrush(size) {
  const c = document.createElement('canvas');
  c.width = size * 2; c.height = size * 2;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size, size, 0, size, size, size);
  g.addColorStop(0,    'rgba(140, 255, 200, 0.55)');
  g.addColorStop(0.45, 'rgba(108, 255, 182, 0.18)');
  g.addColorStop(1,    'rgba(108, 255, 182, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size * 2, size * 2);
  return c;
}
// sz[i] ∈ [0.5, 2.1] → r = sz[i] → brushR = r * 3 ∈ [1.5, 6.3]
const DUST_BRUSHES = [4, 8, 16].map(makeDustBrush);
function getDustBrush(r) {
  if (r <= 3) return DUST_BRUSHES[0];
  if (r <= 7) return DUST_BRUSHES[1];
  return DUST_BRUSHES[2];
}

const N = 120;

export default function BioDust() {
  const canvasRef = useRef(null);
  const rafRef    = useRef();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
      ctx.fillStyle = 'rgba(2, 26, 20, 0)'; // transparent — sits over the BG
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    const px = new Float32Array(N);
    const py = new Float32Array(N);
    const vx = new Float32Array(N);
    const vy = new Float32Array(N);
    const sz = new Float32Array(N);
    const ph = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      px[i] = Math.random() * canvas.width;
      py[i] = Math.random() * canvas.height;
      vx[i] = (Math.random() - 0.5) * 0.06;
      vy[i] = (Math.random() - 0.5) * 0.06;
      sz[i] = 0.5 + Math.random() * 1.6;
      ph[i] = Math.random() * Math.PI * 2;
    }

    const startTime = performance.now();
    const draw = () => {
      const t = (performance.now() - startTime) * 0.001;
      const w = canvas.width, h = canvas.height;
      // Trail fade: a very low alpha teal overlay that pulls dust toward
      // the bio base, leaving the previous frame's motes dimly visible.
      ctx.fillStyle = 'rgba(2, 26, 20, 0.08)';
      ctx.fillRect(0, 0, w, h);

      // No audio reactivity — read the active theme to read globalTemperature
      // is unnecessary here. Dust is purely atmospheric.
      void useAudioStore.getState; // (referenced to keep parity with the
      // store-typed pattern; the call is cheap and no React re-render fires.)

      const speed = reduced ? 0.0 : 0.18;
      for (let i = 0; i < N; i++) {
        // Slow field — same sinusoid shape as BioTendrils but at lower freq
        const a = Math.sin(px[i] * 0.0014 + t * 0.18 + ph[i]) +
                  Math.cos(py[i] * 0.0017 - t * 0.13);
        vx[i] += Math.cos(a) * 0.012;
        vy[i] += Math.sin(a) * 0.012;
        vx[i] *= 0.96;
        vy[i] *= 0.96;
        px[i] += vx[i] * speed;
        py[i] += vy[i] * speed;
        if (px[i] < 0) px[i] = w; if (px[i] > w) px[i] = 0;
        if (py[i] < 0) py[i] = h; if (py[i] > h) py[i] = 0;

        // Draw the mote — pre-rasterized brush stamp (no allocation per frame)
        const r      = sz[i];
        const brushR = r * 3;
        const brush  = getDustBrush(brushR);
        ctx.drawImage(brush, px[i] - brushR, py[i] - brushR, brushR * 2, brushR * 2);
      }

      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-10"
      style={{ mixBlendMode: 'screen' }}
    />
  );
}
