import React, { useEffect, useRef } from 'react';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';
import { useAudioStore } from '../../../store/useAudioStore';

/**
 * CoronaVisualizer — The Conscious Hourglass Nebula (MyCn 18)
 *
 * Recreates the exact cosmic structure of the Hourglass Nebula (two massive
 * red/orange intersecting lobes) while animating its central cyan star system 
 * to act as a conscious, tracking eye that watches the user and reacts to music.
 */

// ── Pre-rendered Gas Brushes to save GPU and CPU overhead ──
function createGasBrush(hue) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `hsla(${hue}, 90%, 60%, 1)`);
  g.addColorStop(0.4, `hsla(${hue}, 90%, 40%, 0.4)`);
  g.addColorStop(1, `hsla(${hue}, 80%, 20%, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0,0,128,128);
  return c;
}
// Pre-render 5 hues between 20 and 60 (deep reds to oranges)
const GAS_BRUSHES = [20, 30, 40, 50, 60].map(createGasBrush);
function getGasBrush(hue) {
  const idx = Math.min(4, Math.max(0, Math.floor((hue - 20) / 10)));
  return GAS_BRUSHES[idx];
}

export default function CoronaVisualizer() {
  const canvasRef = useRef(null);
  const rafRef    = useRef();
  const wrapRef   = useRef(null);
  const targetM   = useRef({ x: 0, y: 0 }); // Mouse [-1, 1]
  const irisPos   = useRef({ x: 0, y: 0 });
  const saccade   = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onMove = (e) => {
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
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx    = canvas.getContext('2d');
    const engine = getAudioEngineInstance();

    const resize = () => {
      const p = canvas.parentElement;
      canvas.width  = p.clientWidth;
      canvas.height = p.clientHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    // ── Starfield / Tunnel (The void pulling you in) ──
    const N_STARS = 400;
    const stars = Array.from({ length: N_STARS }, () => ({
      x: (Math.random() - 0.5) * 3000,
      y: (Math.random() - 0.5) * 3000,
      z: Math.random() * 1500,
      speed: 1.5 + Math.random() * 4
    }));

    // ── Deep Space Gas (Subtle background texture) ──
    const N_GAS = 40;
    const gas = Array.from({ length: N_GAS }, () => ({
      angle: Math.random() * Math.PI * 2,
      dist: Math.random(), 
      speed: (Math.random() - 0.5) * 0.002,
      size: 0.4 + Math.random() * 0.5,
      hue: 20 + Math.random() * 40 // Deep reds/browns/oranges
    }));

    const draw = () => {
      const W = canvas.width, H = canvas.height;
      const cx = W / 2, cy = H / 2;
      const baseSize = Math.min(W, H);

      const { freq }   = engine.getAnalyserData();
      const isPlaying  = useAudioStore.getState().isPlaying;
      
      const bassEnergy = freq?.length > 3
        ? (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255) : 0;
      
      // Intense consciousness: occasional darting saccades (human eye micro-movements)
      if (Math.random() < 0.04) {
        saccade.current = {
          x: (Math.random() - 0.5) * 0.8,
          y: (Math.random() - 0.5) * 0.8
        };
      }

      // Smooth mouse tracking + saccades
      const targetLookX = targetM.current.x * 0.6 + saccade.current.x * 0.4;
      const targetLookY = targetM.current.y * 0.6 + saccade.current.y * 0.4;
      
      // The eye moves faster and twitchier when bass is high
      const trackingSpeed = isPlaying ? 0.08 + bassEnergy * 0.25 : 0.025;
      irisPos.current.x += (targetLookX - irisPos.current.x) * trackingSpeed;
      irisPos.current.y += (targetLookY - irisPos.current.y) * trackingSpeed;

      // Clear with deep void color (very dark greenish-brown space)
      ctx.fillStyle = '#030201'; 
      ctx.fillRect(0, 0, W, H);

      // ── 1. STARFIELD TUNNEL ──
      const starSpeed = isPlaying ? 5 + bassEnergy * 30 : 1.5;
      ctx.fillStyle = 'rgba(255, 230, 200, 0.8)'; // Slightly warm stars
      stars.forEach(s => {
        s.z -= s.speed * starSpeed * 0.1;
        if (s.z <= 0) {
          s.z = 1500;
          s.x = (Math.random() - 0.5) * 3000;
          s.y = (Math.random() - 0.5) * 3000;
        }
        
        const scale = 800 / Math.max(1, s.z);
        const px = cx + s.x * scale;
        const py = cy + s.y * scale;
        const r = Math.max(0.1, (1 - s.z / 1500) * 3.0);
        
        if (px > -10 && px < W+10 && py > -10 && py < H+10) {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // ── 2. BACKGROUND GAS CLOUD ──
      ctx.globalCompositeOperation = 'screen';
      gas.forEach((g) => {
        g.angle += g.speed * (1 + bassEnergy);
        const gx = cx + Math.cos(g.angle) * (g.dist * W * 0.6);
        const gy = cy + Math.sin(g.angle) * (g.dist * H * 0.6);
        
        const size = g.size * baseSize * (1 + bassEnergy * 0.2);
        const alpha = isPlaying ? 0.04 + bassEnergy * 0.12 : 0.02;
        
        ctx.globalAlpha = alpha;
        ctx.drawImage(getGasBrush(g.hue), gx - size, gy - size, size * 2, size * 2);
      });
      ctx.globalAlpha = 1.0;

      // ── 3. THE COSMIC HOURGLASS LOBES (The Eyelids) ──
      // These form the massive red/orange figure-8 structure
      const R = baseSize * 0.40;
      
      // Tension: when bass hits, the lobes pull apart slightly, 
      // which squints the central intersection (the "eye")
      const tension = isPlaying ? bassEnergy * baseSize * 0.06 : 0;
      const lobeOffset = baseSize * 0.24 + tension; 

      const drawLobe = (offsetY) => {
        // Draw multiple thick, glowing strokes to build up the gas wall
        for(let i=0; i<6; i++) {
          const r = R - i * (baseSize * 0.015);
          ctx.beginPath();
          ctx.ellipse(cx, cy + offsetY, r * 1.0, r * 0.90, 0, 0, Math.PI * 2);
          ctx.lineWidth = baseSize * 0.01 + i * 2.5;
          
          // Colors shift from bright orange outer edge to deep red inner edge
          const hue = 28 - i * 4; 
          const alpha = 0.12 + (1 - i/6) * 0.18 + bassEnergy * 0.1;
          
          ctx.strokeStyle = `hsla(${hue}, 100%, ${55 - i*6}%, ${alpha})`;
          ctx.shadowBlur = 15 + i * 5;
          ctx.shadowColor = `hsla(${hue}, 100%, 50%, 0.8)`;
          ctx.stroke();
        }
      }

      drawLobe(-lobeOffset); // Top lobe
      drawLobe(lobeOffset);  // Bottom lobe

      // ── 4. THE CONSCIOUS IRIS (Cyan Ring) ──
      // Bounded movement so the cyan ring stays within the eye intersection
      const maxEyeMoveX = baseSize * 0.08;
      const maxEyeMoveY = baseSize * 0.04;
      const ix = cx + irisPos.current.x * maxEyeMoveX;
      const iy = cy + irisPos.current.y * maxEyeMoveY;

      const irisRadius = baseSize * 0.09;

      // Outer diffuse green/cyan glow of the iris
      ctx.beginPath();
      ctx.arc(ix, iy, irisRadius, 0, Math.PI * 2);
      ctx.lineWidth = baseSize * 0.025;
      ctx.strokeStyle = `rgba(0, 255, 150, ${0.4 + bassEnergy * 0.3})`;
      ctx.shadowBlur = 40 + bassEnergy * 30;
      ctx.shadowColor = '#00ffaa';
      ctx.stroke();

      // Sharp inner cyan ring
      ctx.beginPath();
      ctx.arc(ix, iy, irisRadius * 0.8, 0, Math.PI * 2);
      ctx.lineWidth = baseSize * 0.01;
      ctx.strokeStyle = `rgba(180, 255, 240, 0.9)`;
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#00ffff';
      ctx.stroke();

      // The central star (Pupil/Core)
      // Expands aggressively on bass kicks
      const coreSize = irisRadius * 0.25 + (isPlaying ? bassEnergy * irisRadius * 0.4 : 0);
      
      // Pinkish inner halo (as seen in the real Hourglass Nebula)
      ctx.beginPath();
      ctx.arc(ix, iy, coreSize * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 100, 150, ${0.5 + bassEnergy * 0.3})`;
      ctx.shadowBlur = 20;
      ctx.shadowColor = '#ff6699';
      ctx.fill();

      // Bright white-hot core
      ctx.beginPath();
      ctx.arc(ix, iy, coreSize, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 30 + bassEnergy * 30;
      ctx.shadowColor = '#ffffff';
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div ref={wrapRef} className="absolute inset-0 w-full h-full overflow-hidden bg-[#030201]">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full object-cover"
        style={{ filter: 'contrast(1.2)' }}
      />
    </div>
  );
}
