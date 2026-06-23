import React, { useEffect, useRef } from 'react';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';
import { useAudioStore } from '../../../store/useAudioStore';

/**
 * BioTendrils — full-screen canvas 2D visualizer for the BIOLUMINESCENCE theme.
 *
 * Design language:
 *   - Flow-field advection (no orbits, no gravity). Each particle reads a
 *     smoothly-varying 2D vector field built from summed sinusoids and steers
 *     itself through it. The result is tendril-like ribbons, not clustered
 *     orbs.
 *   - Additive ribbon trails. Each particle deposits a soft additive footprint
 *     on the BG canvas that fades over ~30 frames. Trails lengthen with the
 *     global bloom pulse.
 *   - Proximity bloom events. When two particles get close, a soft bioluminescent
 *     flash is drawn at the midpoint. No physics impulse.
 *   - Bass-kick → bloom pulse. The lowest 4 freq bins drive a global scalar
 *     that raises the BG alpha and trail length, then decays smoothly.
 *   - Mouse tilt (perspective rotate on the wrapper, lerped).
 *   - Mouse hover in VOID tab leaves a soft bio-bloom that lingers ~1.6s.
 *
 * Performance: typed arrays, half-res BG canvas, full-res FG canvas, no
 * per-frame allocations. 60fps target on a 2018 MacBook Air.
 */

// ── Pre-rasterized soft radial brush for the FG nucleus (done once) ─────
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
const BRUSHES = [8, 18, 36, 70].map(makeBrush);
function getBrush(radius) {
  if (radius <= 4)  return BRUSHES[0];
  if (radius <= 12) return BRUSHES[1];
  if (radius <= 24) return BRUSHES[2];
  return BRUSHES[3];
}

// ── Palette: bio-only, all additive. No JET colormap, no SVG filter. ────
// Pre-built `hsla(…) ` strings so the hot path is just string concat.
const TRAIL_HEX    = '108, 230, 170';   // soft teal-green (deep BG deposit)
const PARTICLE_HEX = '108, 255, 182';   // luminous teal
const HIGHLIGHT_HEX = '77, 255, 210';   // mint
const TRANSIENT_HEX = '200, 255, 77';   // chartreuse (bass transients)

function color(hex, alpha) {
  return `rgba(${hex}, ${alpha})`;
}

// ── 2D flow field. Cheap Perlin-substitute: two rotated sine waves ──────
function flowAngle(x, y, t) {
  // Three sinusoids of differing frequency at 30°/120° phase. Output is an
  // angle in radians. Smooth, divergence-free-ish, no allocations.
  const a = Math.sin(x * 0.0042 + t * 0.00035) + Math.cos(y * 0.0051 - t * 0.00045);
  const b = Math.sin((x + y) * 0.0029 + t * 0.0007) - Math.cos((x - y) * 0.0037 - t * 0.0006);
  const c = Math.sin(x * 0.008 + y * 0.008 - t * 0.001) * 0.4;
  return a * 0.85 + b * 0.55 + c; // ≈ [-1.5, 1.5] rad
}

export default function BioTendrils() {
  const bgRef  = useRef(null);
  const fgRef  = useRef(null);
  const wrapRef = useRef(null);
  const rafRef  = useRef();
  const targetM = useRef({ x: 0, y: 0 });
  const smoothM = useRef({ x: 0, y: 0 });

  // Hover-bloom: array of recent mouse positions, each with a fading intensity
  const hoverRef = useRef([]);

  // Reduced motion: stop the flow entirely, particles drift with a tiny
  // static field. Read once at mount, react to changes via a media query listener.
  const reducedRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => { reducedRef.current = mq.matches; };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Mouse — only inside this element. Tilt + hover-bloom capture.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width)  * 2 - 1;
      const y = ((e.clientY - r.top)  / r.height) * 2 - 1;
      targetM.current = { x, y };
      // Append a hover footprint; cap the array to keep work bounded.
      hoverRef.current.push({ x: e.clientX - r.left, y: e.clientY - r.top, life: 1.0, t: performance.now() });
      if (hoverRef.current.length > 24) hoverRef.current.shift();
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
      // BG at half res — visual loss is invisible after the additive blur.
      bg.width  = Math.floor(p.clientWidth  / 2);
      bg.height = Math.floor(p.clientHeight / 2);
      fg.width  = p.clientWidth;
      fg.height = p.clientHeight;
      // Bio BG starts deep teal, not black — particles travel on a living
      // substrate, not a void. The fade still pulls toward it.
      bgCtx.fillStyle = '#021a14';
      bgCtx.fillRect(0, 0, bg.width, bg.height);
    };
    resize();
    window.addEventListener('resize', resize);

    // ── Particle pool ─────────────────────────────────────────────────
    // 80 tendrils: enough density for the ribbon-trail aesthetic, few enough
    // that the O(n²) proximity check stays cheap.
    const N = 80;
    const px  = new Float32Array(N);
    const py  = new Float32Array(N);
    const vx  = new Float32Array(N);
    const vy  = new Float32Array(N);
    // Each particle's freq bin index (read every frame for the audio response)
    const fi  = new Uint8Array(N);
    // Each particle's phase offset — so they don't all bend the same way
    const ph  = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      px[i] = Math.random() * bg.width;
      py[i] = Math.random() * bg.height;
      vx[i] = (Math.random() - 0.5) * 0.4;
      vy[i] = (Math.random() - 0.5) * 0.4;
      fi[i] = Math.floor(Math.random() * 64);
      ph[i] = Math.random() * Math.PI * 2;
    }

    let bloomPulse = 0;          // 0..1, rises on bass kick, decays smoothly
    let prevBass   = 0;
    const startTime = performance.now();

    const draw = () => {
      // ── Tilt: smooth the mouse → wrapper transform ───────────────────
      smoothM.current.x += (targetM.current.x - smoothM.current.x) * 0.045;
      smoothM.current.y += (targetM.current.y - smoothM.current.y) * 0.045;
      if (wrapRef.current) {
        wrapRef.current.style.transform =
          `perspective(1100px) rotateX(${smoothM.current.y * -5}deg) rotateY(${smoothM.current.x * 5}deg) scale(1.04)`;
      }

      const isPlaying = useAudioStore.getState().isPlaying;
      const globalTemp = useAudioStore.getState().globalTemperature;
      const { freq } = engine.getAnalyserData();
      const cx = bg.width / 2, cy = bg.height / 2;
      const now = performance.now();
      const t = (now - startTime) * 0.001;

      // ── Bass energy → bloom pulse ────────────────────────────────────
      const bassEnergy = freq?.length > 0
        ? (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255)
        : 0;
      // Rise on kick (positive delta), decay otherwise. Smoother than RMS.
      const bassKick = Math.max(0, bassEnergy - prevBass);
      prevBass = bassEnergy * 0.7 + prevBass * 0.3; // smoothed bass for next frame
      bloomPulse = Math.min(1.0, bloomPulse * 0.94 + bassKick * 6.0);
      if (!isPlaying) bloomPulse *= 0.92; // die out fast when paused

      // ── BG fade — symmetric cooling, but tinted toward bio base ──────
      // The base is teal #021a14. We fade with a low-alpha teal overlay so
      // trails accumulate in the teal range, not toward black. When paused
      // and cold, fades to the base faster so old trails don't linger.
      const baseFade = isPlaying ? 0.025 : (0.06 - globalTemp * 0.04);
      // Fade toward actual bio base #021a14 (dark teal) — prevents trails from
      // accumulating toward an over-bright hue instead of the background colour.
      bgCtx.fillStyle = `rgba(2, 26, 20, ${baseFade})`;
      bgCtx.fillRect(0, 0, bg.width, bg.height);

      // ── Physics: flow-field advection ────────────────────────────────
      const reduced = reducedRef.current;
      const fieldStrength = reduced ? 0.0 : (0.18 + bloomPulse * 0.18);
      const speed = reduced ? 0.1 : (0.35 + bloomPulse * 0.35);

      for (let i = 0; i < N; i++) {
        const e = freq?.length > fi[i] ? freq[fi[i]] / 255 : 0;

        // 1) Advection: read the flow field at the particle's current position.
        //    The field warps slightly with audio mid energy — kicks ripple
        //    the field, treble roughens it.
        const angle = flowAngle(px[i] + ph[i] * 30, py[i] - ph[i] * 22, t * 1000);
        const midWarp = freq?.length > 16 ? (freq[8] + freq[16]) / (2 * 255) * 0.4 : 0;
        vx[i] += Math.cos(angle) * fieldStrength * (1 + midWarp);
        vy[i] += Math.sin(angle) * fieldStrength * (1 + midWarp);

        // 2) Audio energy: a gentle push along the flow direction
        const k = e * 0.6;
        vx[i] *= (1 + k * 0.04);
        vy[i] *= (1 + k * 0.04);

        // 3) Soft cap on speed — tendrils shouldn't whip
        const spd = Math.hypot(vx[i], vy[i]);
        const maxSpd = 1.4 + bloomPulse * 0.6;
        if (spd > maxSpd) { vx[i] = vx[i] / spd * maxSpd; vy[i] = vy[i] / spd * maxSpd; }

        // 4) Damping — keep tendrils gliding, not racing
        const damping = reduced ? 0.94 : 0.965;
        vx[i] *= damping;
        vy[i] *= damping;

        // 5) Move
        px[i] += vx[i] * speed;
        py[i] += vy[i] * speed;

        // 6) Wrap around the edges (toroidal) so tendrils flow through
        //    the whole frame without colliding with hard walls
        if (px[i] < -10) px[i] = bg.width + 10;
        if (px[i] > bg.width + 10)  px[i] = -10;
        if (py[i] < -10) py[i] = bg.height + 10;
        if (py[i] > bg.height + 10) py[i] = -10;
      }

      // ── Proximity bloom events (no physics impulse) ─────────────────
      // Cheap O(n²) — n=80, ≤3160 checks, well under one frame.
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const dx = px[j] - px[i], dy = py[j] - py[i];
          const d2 = dx * dx + dy * dy;
          if (d2 < 30 && d2 > 0.01) {              // 5.5px proximity
            const spx = (px[i] + px[j]) / 2, spy = (py[i] + py[j]) / 2;
            const prox = 1 - d2 / 30;              // 0..1, closer = brighter
            // Coloured proximity bloom: bright core + wider soft halo
            const bloomHex = prox > 0.7 ? TRANSIENT_HEX : HIGHLIGHT_HEX;
            const bloomR   = 14 + prox * 22;
            const bloomA   = (0.08 + prox * 0.18) * (0.6 + bloomPulse * 0.8);
            bgCtx.beginPath();
            bgCtx.arc(spx, spy, bloomR * 0.42, 0, Math.PI * 2);
            bgCtx.fillStyle = `rgba(${bloomHex}, ${Math.min(1, bloomA * 2.8)})`;
            bgCtx.fill();
            bgCtx.beginPath();
            bgCtx.arc(spx, spy, bloomR, 0, Math.PI * 2);
            bgCtx.fillStyle = `rgba(${bloomHex}, ${bloomA * 0.4})`;
            bgCtx.fill();
          }
        }
      }

      // ── Render pass: per-particle BG trail + FG nucleus ─────────────
      const scaleX = fg.width  / bg.width;
      const scaleY = fg.height / bg.height;
      fgCtx.clearRect(0, 0, fg.width, fg.height);

      for (let i = 0; i < N; i++) {
        const e  = freq?.length > fi[i] ? freq[fi[i]] / 255 : 0;
        // Base radius: small, soft. Pulses on its own audio band + bloom pulse.
        const r  = (1.2 + e * 4.5 + bloomPulse * 1.4) * 0.5;

        // 1) BG trail deposit — additive teal footprint. Strength rises
        //    with the particle's audio energy AND the global bloom pulse.
        const heatR  = r * 5.0;
        const brush  = getBrush(heatR);
        const alpha  = Math.min(0.30,
          0.012 + globalTemp * 0.04 + e * (0.04 + bloomPulse * 0.18));
        bgCtx.globalAlpha = alpha;
        bgCtx.drawImage(brush, px[i] - heatR, py[i] - heatR, heatR * 2, heatR * 2);
        bgCtx.globalAlpha = 1;

        // 2) FG nucleus — multi-layer soft glow, mint-leaning.
        const fx = px[i] * scaleX;
        const fy = py[i] * scaleY;
        const fr = r * scaleX;

        // Mid-energy particles get a chartreuse hint (transient excitement)
        const hex = (fi[i] < 8) ? TRANSIENT_HEX
                  : (fi[i] < 28) ? HIGHLIGHT_HEX
                  : PARTICLE_HEX;

        // Outer halo
        fgCtx.beginPath();
        fgCtx.fillStyle = color(hex, 0.010 + bloomPulse * 0.02);
        fgCtx.arc(fx, fy, fr * 3.0, 0, Math.PI * 2);
        fgCtx.fill();
        // Mid glow
        fgCtx.beginPath();
        fgCtx.fillStyle = color(hex, 0.06);
        fgCtx.arc(fx, fy, fr * 1.6, 0, Math.PI * 2);
        fgCtx.fill();
        // Inner corona
        fgCtx.beginPath();
        fgCtx.fillStyle = color(hex, 0.18);
        fgCtx.arc(fx, fy, fr * 0.85, 0, Math.PI * 2);
        fgCtx.fill();
        // Hot nucleus
        fgCtx.beginPath();
        fgCtx.fillStyle = color(hex, 0.55);
        fgCtx.arc(fx, fy, fr * 0.32, 0, Math.PI * 2);
        fgCtx.fill();
      }

      // ── Hover-bloom: draw lingering bio-blooms at recent mouse positions ─
      if (hoverRef.current.length > 0) {
        const nowMs = performance.now();
        const next = [];
        for (let k = 0; k < hoverRef.current.length; k++) {
          const h = hoverRef.current[k];
          const age = (nowMs - h.t) / 1600; // 1.6s lifetime
          if (age >= 1) continue;
          h.life = 1 - age;
          fgCtx.beginPath();
          fgCtx.fillStyle = color(HIGHLIGHT_HEX, 0.18 * h.life);
          fgCtx.arc(h.x, h.y, 28 + (1 - h.life) * 50, 0, Math.PI * 2);
          fgCtx.fill();
          next.push(h);
        }
        hoverRef.current = next;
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
      <div
        className="absolute inset-0 w-full h-full"
        style={{ willChange: 'transform' }}
      >
        {/* Tendril BG — soft additive teal substrate */}
        <canvas
          ref={bgRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ filter: 'blur(1.5px)', opacity: 0.95 }}
        />
        {/* Nuclei — soft additive glow, no JET filter */}
        <canvas
          ref={fgRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ mixBlendMode: 'screen' }}
        />
      </div>
    </div>
  );
}
