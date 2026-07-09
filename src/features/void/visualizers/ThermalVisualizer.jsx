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
  g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.7,  'rgba(255,255,255,0.25)');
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
export default function ThermalVisualizer() {
  const bgRef   = useRef(null);
  const fgRef   = useRef(null);
  const wrapRef = useRef(null);
  const scanlineRef = useRef(null);
  const rafRef  = useRef();
  
  const targetM = useRef({ x: 0, y: 0 });
  const smoothM = useRef({ x: 0, y: 0 });
  const smoothZ = useRef(0);

  // Mouse tracking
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
    const bgCtx = bg.getContext('2d', { alpha: false }); // Opaque for speed
    const fgCtx = fg.getContext('2d');
    const engine = getAudioEngineInstance();

    const resize = () => {
      const p = bg.parentElement;
      // Downsampling for performance + natural fluid smoothing
      bg.width  = Math.floor(p.clientWidth  / 2);
      bg.height = Math.floor(p.clientHeight / 2);
      fg.width  = p.clientWidth;
      fg.height = p.clientHeight;
      bgCtx.fillStyle = 'black';
      bgCtx.fillRect(0, 0, bg.width, bg.height);
    };
    resize();
    window.addEventListener('resize', resize);

    const N  = 24;
    const px     = new Float32Array(N);
    const py     = new Float32Array(N);
    const vx     = new Float32Array(N);
    const vy     = new Float32Array(N);
    const t_arr  = new Float32Array(N);   
    const br     = new Float32Array(N);   
    const fi     = new Uint8Array(N);     
    const bandId = new Uint8Array(N);     
    const oDir   = new Int8Array(N);      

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
      const isPlaying  = useAudioStore.getState().isPlaying;
      const globalTemp = useAudioStore.getState().globalTemperature;
      const { freq }   = engine.getAnalyserData();
      const cx = bg.width / 2, cy = bg.height / 2;
      const shortSide  = Math.min(bg.width, bg.height);

      let sub = 0;
      let mud = 0;
      let air = 0;
      let totalEnergy = 0;

      if (isPlaying && freq?.length) {
        sub = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
        for(let k=10; k<25; k++) mud += freq[k];
        mud /= (15 * 255);
        for(let k=40; k<60; k++) air += freq[k];
        air /= (20 * 255);
        for(let k=0; k<32; k++) totalEnergy += freq[k];
      }

      const isSilent = isPlaying && totalEnergy < 10;

      // ── Paralaje Suave (Cero Rebote Z) ──
      smoothM.current.x += (targetM.current.x - smoothM.current.x) * 0.055;
      smoothM.current.y += (targetM.current.y - smoothM.current.y) * 0.055;
      
      if (wrapRef.current) {
        wrapRef.current.style.transform =
          `perspective(1100px) rotateX(${smoothM.current.y * -15}deg) rotateY(${smoothM.current.x * 15}deg) scale(1.09)`;
      }

      // ── Scanlines Dinámicas ──
      if (scanlineRef.current) {
        scanlineRef.current.style.opacity = 0.05 + mud * 0.5;
      }

      // ── BG thermal fade (Acumulación y Ghosting Extremo) ──
      let fadeRate = isPlaying ? 0.0035 : (0.018 - globalTemp * 0.016);
      
      // Burn-in effect when Sub is huge
      if (isPlaying && sub > 0.9) {
        fadeRate = 0.0001; 
      }
      // Instant freeze/collapse on silence
      if (isSilent) {
        fadeRate = 0.25; 
      }
      
      bgCtx.fillStyle = `rgba(0,0,0,${fadeRate})`;
      bgCtx.fillRect(0, 0, bg.width, bg.height);
      fgCtx.clearRect(0, 0, fg.width, fg.height);

      // ── Sensor Dañado (Píxeles muertos por AIR) ──
      if (isPlaying && air > 0.5 && Math.random() > 0.7) {
        const numDead = Math.floor(Math.random() * 8) + 3;
        bgCtx.fillStyle = 'rgba(255, 255, 255, 1.0)';
        for (let k = 0; k < numDead; k++) {
          bgCtx.fillRect(Math.random() * bg.width, Math.random() * bg.height, 4, 4);
        }
      }

      // Reducido para que la mancha central no sea tan monstruosa y no pulse violentamente
      const coreHeatR = 25 + sub * 10 + globalTemp * 15;
      const coreBrush = getBrush(coreHeatR);
      // Alpha drásticamente reducido para que tarde más en "calentar"
      bgCtx.globalAlpha = 0.005 + globalTemp * 0.08;
      bgCtx.drawImage(coreBrush, cx - coreHeatR, cy - coreHeatR, coreHeatR * 2, coreHeatR * 2);
      bgCtx.globalAlpha = 1.0;

      const activeBand = Math.floor(performance.now() / 20000) % 3;

      // ── Physics: Spirograph Paths & Caos ──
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

        // Viento Térmico (Convección) - Frecuencias medias empujan hacia arriba
        if (isPlaying && mud > 0.3) {
          vy[i] -= mud * 0.8;
        }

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

      // ── Elastic collisions & Shockwaves (Física de Caos) ──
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

              // Ondas de choque repulsivas a vecinos si el golpe es fuerte
              if (sub > 0.6) {
                for(let k = 0; k < N; k++) {
                  if (k !== i && k !== j) {
                    const dkX = px[k] - spx;
                    const dkY = py[k] - spy;
                    const dk2 = dkX*dkX + dkY*dkY;
                    if (dk2 < 8000) { 
                      const force = 30.0 / Math.max(10, dk2);
                      vx[k] += dkX * force * sub;
                      vy[k] += dkY * force * sub;
                    }
                  }
                }
              }
            }
          }
        }
      }

      // ── Render pass ──
      const scaleX = fg.width  / bg.width;
      const scaleY = fg.height / bg.height;
      const tempVis = 0.06 + globalTemp * 0.52;
      const coreRadius = (4.0 + sub * 7 + globalTemp * 5) * 1.5 * scaleX;

      fgCtx.beginPath();
      fgCtx.fillStyle = starColorAlpha(sub, 0.002 * tempVis);
      fgCtx.arc(cx * scaleX, cy * scaleY, coreRadius * 3.0, 0, Math.PI * 2);
      fgCtx.fill();

      for (let i = 0; i < N; i++) {
        const e  = freq?.length > fi[i] ? freq[fi[i]] / 255 : 0;
        // Orbes más pequeños
        const r  = (br[i] + e * 8.0) * 0.55; 
        const isActive = bandId[i] === activeBand;

        const fx = px[i] * scaleX;
        const fy = py[i] * scaleY;
        const fr = r * scaleX * 1.15;

        if (isActive) {
          const heatR = r * (4.0 + globalTemp * 3.0); // Gotas más controladas
          const brush = getBrush(heatR);
          // Reducimos la velocidad de calentamiento por depósito
          const depAlpha = Math.min(0.8, 0.005 + globalTemp * 0.05 + e * (0.03 + globalTemp * 0.1));
          
          bgCtx.globalAlpha = depAlpha;
          bgCtx.drawImage(brush, px[i] - heatR, py[i] - heatR, heatR * 2, heatR * 2);
          bgCtx.globalAlpha = 1;

          fgCtx.beginPath();
          fgCtx.fillStyle = starColorAlpha(e, 0.05 * tempVis); 
          fgCtx.arc(fx, fy, fr * 0.6, 0, Math.PI * 2); 
          fgCtx.fill();
        } else {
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
    <div ref={wrapRef} className="absolute inset-0 w-full h-full overflow-hidden bg-black" style={{ transformStyle: 'preserve-3d' }}>

      {/* SVG Thermal Colormap (Fixed WebKit Contrast Bug) */}
      <svg width="0" height="0" className="absolute pointer-events-none">
        <defs>
          <filter id="thermal-colormap" colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation="8" />
            <feColorMatrix type="matrix" values="
              3.5 0 0 0 -1.25
              3.5 0 0 0 -1.25
              3.5 0 0 0 -1.25
              0   0 0 1 0"/>
            <feComponentTransfer>
              <feFuncR type="table" tableValues="0.00 0.00 0.00 0.00 0.60 1.00 1.00 1.00 1.00"/>
              <feFuncG type="table" tableValues="0.00 0.00 0.50 0.90 0.90 0.90 0.50 0.00 1.00"/>
              <feFuncB type="table" tableValues="0.00 0.65 1.00 0.55 0.00 0.00 0.00 0.00 1.00"/>
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>

      <div className="absolute inset-0 w-full h-full" style={{ willChange: 'transform' }}>
        {/* Heatmap — Blur + Contrast (Mercurio Líquido) procesado dentro del SVG */}
        <canvas
          ref={bgRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ 
            filter: 'url(#thermal-colormap)', 
            opacity: 1.0 
          }}
        />
        {/* Orb nuclei */}
        <canvas
          ref={fgRef}
          className="absolute inset-0 w-full h-full object-cover mix-blend-screen"
        />
        
        {/* Scanlines CRT (Ruido analógico) */}
        <div 
          ref={scanlineRef}
          className="absolute inset-0 pointer-events-none mix-blend-overlay"
          style={{
            backgroundImage: 'linear-gradient(rgba(0,0,0,0) 50%, rgba(0,0,0,0.5) 50%)',
            backgroundSize: '100% 4px',
            opacity: 0.1
          }}
        />
      </div>
    </div>
  );
}
