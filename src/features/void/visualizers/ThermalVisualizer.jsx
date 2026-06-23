import React, { useEffect, useRef } from 'react';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';
import { useAudioStore } from '../../../store/useAudioStore';

// ─── Pre-rasterize a single soft radial brush (done once, reused every frame) ──
function makeBrush(size) {
  const c = document.createElement('canvas');
  c.width = size * 2; c.height = size * 2;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size, size, 0, size, size, size);
  g.addColorStop(0,    'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.7,  'rgba(255,255,255,0.15)');
  g.addColorStop(1,    'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size * 2, size * 2);
  return c;
}
const BRUSHES = [20, 50, 110, 220].map(makeBrush);

function getBrush(radius) {
  if (radius <= 10)  return BRUSHES[0];
  if (radius <= 25)  return BRUSHES[1];
  if (radius <= 55)  return BRUSHES[2];
  return BRUSHES[3];
}

// ─── Stellar calorimetry palette (cold=deep red, hot=white-cyan) ────────────
const STAR_COLORS = [
  'hsla(8,   100%, 55%, ',
  'hsla(22,  100%, 60%, ',
  'hsla(42,  100%, 68%, ',
  'hsla(55,  100%, 80%, ',
  'hsla(50,  100%, 95%, ',
  'hsla(185, 100%, 92%, ',
];

function starColorAlpha(energy, alpha) {
  const idx = Math.min(5, Math.floor(energy * 6));
  return STAR_COLORS[idx] + alpha + ')';
}

// ─── Component ───────────────────────────────────────────────────────────────
/**
 * ThermalVisualizer — "heating the interface" design.
 *
 * Design philosophy:
 *   - 24 orbs orbit in 3 concentric bands (inner / mid / outer) via Spirograph paths.
 *   - Physics: radial spring keeps each orb near its assigned orbit radius.
 *   - FG orb glow is intentionally extremely soft so the particles do not feel 
 *     "disconnected" from the background thermal map.
 *   - The BG heatmap (JET colormap) is the primary temperature indicator:
 *     heat deposits accumulate heavily as the session warms, and fade slowly as it cools.
 *   - Progressive: heatmap starts black, slowly picks up blue → cyan → yellow →
 *     orange → white over the session lifetime, driven strongly by globalTemperature.
 */
export default function ThermalVisualizer() {
  const bgRef   = useRef(null);
  const fgRef   = useRef(null);
  const wrapRef = useRef(null);
  const rafRef  = useRef();
  const targetM = useRef({ x: 0, y: 0 });
  const smoothM = useRef({ x: 0, y: 0 });

  // Mouse tracking (only inside this element)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onMove  = (e) => {
      const r = el.getBoundingClientRect();
      targetM.current = {
        x: ((e.clientX - r.left) / r.width)  * 2 - 1,
        y: ((e.clientY - r.top)  / r.height) * 2 - 1,
      };
    };
    const onLeave = () => { targetM.current = { x: 0, y: 0 }; };
    el.addEventListener('mousemove',  onMove,  { passive: true });
    el.addEventListener('mouseleave', onLeave, { passive: true });
    return () => {
      el.removeEventListener('mousemove',  onMove);
      el.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  useEffect(() => {
    const bg = bgRef.current, fg = fgRef.current;
    if (!bg || !fg) return;
    const bgCtx = bg.getContext('2d');
    const fgCtx = fg.getContext('2d');
    const engine = getAudioEngineInstance();

    const resize = () => {
      const p = bg.parentElement;
      // BG at half res — no visual loss after SVG blur, saves 75% pixel work
      bg.width  = Math.floor(p.clientWidth  / 2);
      bg.height = Math.floor(p.clientHeight / 2);
      fg.width  = p.clientWidth;
      fg.height = p.clientHeight;
      bgCtx.fillStyle = 'black';
      bgCtx.fillRect(0, 0, bg.width, bg.height);
    };
    resize();
    window.addEventListener('resize', resize);

    // ── Particle pool — 24 orbs in 3 intersecting Spirograph bands ─────────
    const N  = 24;
    const px     = new Float32Array(N);
    const py     = new Float32Array(N);
    const vx     = new Float32Array(N);
    const vy     = new Float32Array(N);
    const t_arr  = new Float32Array(N);   // Spirograph angle parameter (t)
    const br     = new Float32Array(N);   // Base visual radius
    const fi     = new Uint8Array(N);     // Audio freq bin index
    const bandId = new Uint8Array(N);     // Which spirograph band (0, 1, 2)
    const oDir   = new Int8Array(N);      // +1 CW, -1 CCW

    // Spirograph parameters for 3 intersecting bands (Hypotrochoids)
    const BAND_R = [0.32, 0.28, 0.40];
    const BAND_r = [0.12, 0.16, 0.08];
    const BAND_d = [0.18, 0.14, 0.22];

    const cx0 = bg.width / 2, cy0 = bg.height / 2;
    for (let i = 0; i < N; i++) {
      const band = i % 3;
      bandId[i] = band;
      oDir[i] = (band === 1) ? -1 : 1; 
      t_arr[i] = (i / N) * Math.PI * 2 * 12;

      px[i] = cx0 + (Math.random() - 0.5) * 10;
      py[i] = cy0 + (Math.random() - 0.5) * 10;
      br[i] = 2.0 + Math.random() * 2.0;
      fi[i] = Math.floor(Math.random() * 64);
    }

    const draw = () => {
      // Smooth mouse → perspective tilt
      smoothM.current.x += (targetM.current.x - smoothM.current.x) * 0.055;
      smoothM.current.y += (targetM.current.y - smoothM.current.y) * 0.055;
      if (wrapRef.current) {
        wrapRef.current.style.transform =
          `perspective(1100px) rotateX(${smoothM.current.y * -7}deg) rotateY(${smoothM.current.x * 7}deg) scale(1.09)`;
      }

      const isPlaying  = useAudioStore.getState().isPlaying;
      const globalTemp = useAudioStore.getState().globalTemperature;
      const { freq }   = engine.getAnalyserData();
      const cx = bg.width / 2, cy = bg.height / 2;
      const shortSide  = Math.min(bg.width, bg.height);

      const activeBand = Math.floor(performance.now() / 20000) % 3;

      const bassEnergy = freq?.length > 0
        ? (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255) : 0;

      // ── BG thermal fade ──────────────────────────────────────────────────
      // Fade heavily scales down as temperature rises, so the heatmap retains heat!
      const baseFade = isPlaying ? 0.0035 : (0.018 - globalTemp * 0.016);
      const fadeRate  = isPlaying ? baseFade * Math.max(0.005, 1.0 - globalTemp * 0.98) : baseFade;
      bgCtx.fillStyle = `rgba(0,0,0,${Math.max(0.0004, fadeRate)})`;
      bgCtx.fillRect(0, 0, bg.width, bg.height);
      fgCtx.clearRect(0, 0, fg.width, fg.height);

      // Central core heat deposit
      const coreHeatR = 38 + bassEnergy * 18 + globalTemp * 30;
      const coreBrush = getBrush(coreHeatR);
      bgCtx.globalAlpha = 0.012 + globalTemp * 0.25;
      bgCtx.drawImage(coreBrush, cx - coreHeatR, cy - coreHeatR, coreHeatR * 2, coreHeatR * 2);
      bgCtx.globalAlpha = 1.0;

      // ── Physics: Spirograph Paths ───────────────────────
      for (let i = 0; i < N; i++) {
        const e = freq?.length > fi[i] ? freq[fi[i]] / 255 : 0;
        const b = bandId[i];

        const baseR = BAND_R[b] * shortSide;
        const baser = BAND_r[b] * shortSide;
        const baseD = BAND_d[b] * shortSide;
        const d = baseD * (1.0 + e * 0.35 + globalTemp * 0.25);

        const diffR = baseR - baser;
        const ratio = diffR / baser;
        const t = t_arr[i];

        const targetX = cx + diffR * Math.cos(t) + d * Math.cos(ratio * t);
        const targetY = cy + diffR * Math.sin(t) - d * Math.sin(ratio * t);

        const tension = isPlaying ? 0.025 : 0.040; 
        vx[i] += (targetX - px[i]) * tension;
        vy[i] += (targetY - py[i]) * tension;

        if (isPlaying && e > 0.4) {
          const dxC = px[i] - cx, dyC = py[i] - cy;
          const distC = Math.max(1, Math.hypot(dxC, dyC));
          vx[i] += (dxC / distC) * (e * 0.6);
        }

        const damping = isPlaying ? (0.85 - e * 0.05) : 0.88;
        vx[i] *= damping;
        vy[i] *= damping;

        px[i] += vx[i];
        py[i] += vy[i];

        const spd = isPlaying
          ? 0.010 + globalTemp * 0.015 + e * 0.02
          : 0.003 + globalTemp * 0.005;
        t_arr[i] += spd * oDir[i];
      }

      // ── Elastic collisions ────────────────────────────────────────────────
      for (let i = 0; i < N; i++) {
        const isActiveI = bandId[i] === activeBand;
        for (let j = i + 1; j < N; j++) {
          const isActiveJ = bandId[j] === activeBand;
          if (!isActiveI || !isActiveJ) continue;

          const dx = px[j] - px[i], dy = py[j] - py[i];
          const d2 = dx * dx + dy * dy;
          if (d2 < 36 && d2 > 0.001) {
            const d  = Math.sqrt(d2);
            const nx = dx / d, ny = dy / d;
            const dot = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny;
            if (dot > 0) {
              const imp = dot * 0.015;
              vx[i] -= imp * nx; vy[i] -= imp * ny;
              vx[j] += imp * nx; vy[j] += imp * ny;
              
              const spx = (px[i] + px[j]) / 2, spy = (py[i] + py[j]) / 2;
              bgCtx.globalAlpha = 0.05 + globalTemp * 0.3;
              bgCtx.drawImage(BRUSHES[1], spx - 25, spy - 25, 50, 50);
              bgCtx.globalAlpha = 1;
            }
          }
        }
      }

      // ── Render pass ──────────────────────────────────────────────────────
      const scaleX = fg.width  / bg.width;
      const scaleY = fg.height / bg.height;

      const tempVis = 0.06 + globalTemp * 0.52;

      // Central plasma core (drawn softly on FG)
      const coreRadius = (4.0 + bassEnergy * 7 + globalTemp * 5) * 1.5 * scaleX;

      fgCtx.beginPath();
      fgCtx.fillStyle = starColorAlpha(bassEnergy, 0.002 * tempVis);
      fgCtx.arc(cx * scaleX, cy * scaleY, coreRadius * 3.0, 0, Math.PI * 2);
      fgCtx.fill();

      fgCtx.beginPath();
      fgCtx.fillStyle = starColorAlpha(bassEnergy, 0.01 * tempVis);
      fgCtx.arc(cx * scaleX, cy * scaleY, coreRadius * 1.7, 0, Math.PI * 2);
      fgCtx.fill();

      fgCtx.beginPath();
      fgCtx.fillStyle = starColorAlpha(bassEnergy, 0.04 * tempVis);
      fgCtx.arc(cx * scaleX, cy * scaleY, coreRadius * 1.0, 0, Math.PI * 2);
      fgCtx.fill();

      for (let i = 0; i < N; i++) {
        const e  = freq?.length > fi[i] ? freq[fi[i]] / 255 : 0;
        const r  = (br[i] + e * 8.0) * 0.60;
        const isActive = bandId[i] === activeBand;

        const fx = px[i] * scaleX;
        const fy = py[i] * scaleY;
        const fr = r * scaleX * 1.15;

        if (isActive) {
          // ACTIVE ORBS: Massive heatmap deposit to create real temperature feel
          const heatR = r * (4.0 + globalTemp * 4.0);
          const brush = getBrush(heatR);
          const depAlpha = Math.min(0.6, 0.01 + globalTemp * 0.08 + e * (0.05 + globalTemp * 0.3));
          
          bgCtx.globalAlpha = depAlpha;
          bgCtx.drawImage(brush, px[i] - heatR, py[i] - heatR, heatR * 2, heatR * 2);
          bgCtx.globalAlpha = 1;

          // FG nucleus — extremely soft so it blends into the background
          fgCtx.beginPath();
          fgCtx.fillStyle = starColorAlpha(e, 0.03 * tempVis); // Much dimmer than before
          fgCtx.arc(fx, fy, fr * 0.6, 0, Math.PI * 2); 
          fgCtx.fill();
        } else {
          // INACTIVE ORBS: heavily twinkling, no sharp edges
          const twinkle = 0.05 + e * 0.5;
          
          fgCtx.shadowBlur = fr * 2.5;
          fgCtx.shadowColor = starColorAlpha(e, twinkle);
          
          fgCtx.beginPath();
          fgCtx.fillStyle = starColorAlpha(e, twinkle * 0.5);
          fgCtx.arc(fx, fy, fr * 0.8, 0, Math.PI * 2); 
          fgCtx.fill();
          
          fgCtx.shadowBlur = 0;
        }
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
    <div ref={wrapRef} className="absolute inset-0 w-full h-full overflow-hidden">

      {/* SVG Thermal Colormap: grayscale BG canvas → JET colours
          Black (cold) → Dark blue → Cyan → Yellow-green → Orange → White (hot) */}
      <svg width="0" height="0" className="absolute pointer-events-none">
        <defs>
          <filter id="thermal-colormap" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values="
              1 0 0 0 0
              1 0 0 0 0
              1 0 0 0 0
              0 0 0 1 0"/>
            <feComponentTransfer>
              <feFuncR type="table" tableValues="0.00 0.00 0.00 0.00 0.60 1.00 1.00 1.00 1.00"/>
              <feFuncG type="table" tableValues="0.00 0.00 0.50 0.90 0.90 0.90 0.50 0.00 1.00"/>
              <feFuncB type="table" tableValues="0.00 0.65 1.00 0.55 0.00 0.00 0.00 0.00 1.00"/>
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>

      <div className="absolute inset-0 w-full h-full" style={{ willChange: 'transform' }}>
        {/* Heatmap — blurred + JET-colorized */}
        <canvas
          ref={bgRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ filter: 'url(#thermal-colormap) blur(1.5px)', opacity: 1.0 }}
        />
        {/* Orb nuclei — screen blend so they don't obscure the heatmap */}
        <canvas
          ref={fgRef}
          className="absolute inset-0 w-full h-full object-cover mix-blend-screen"
        />
      </div>
    </div>
  );
}
