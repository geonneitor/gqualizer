import React, { useEffect, useRef } from 'react';
import { getAudioEngineInstance } from '../../audio/AudioEngine';

export function CanvasVisualizer() {
  const canvasRef = useRef(null);
  const requestRef = useRef();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const engine = getAudioEngineInstance();

    const resizeCanvas = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      // Increase internal resolution for high DPI (Retina) displays for smooth curves
      canvas.width = rect.width * window.devicePixelRatio;
      canvas.height = rect.height * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Smooth state for interpolation (Liquid feel)
    let smoothedFreq = new Float32Array(128).fill(0);
    
    const draw = () => {
      if (!ctx || !canvas) return;
      const rect = canvas.parentElement.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;

      const { freq, time } = engine.getAnalyserData();
      const bufferLength = freq?.length || 128;
      
      // Calculate overall energy for dynamic effects
      let energy = 0;
      if (freq) {
        for(let i=0; i<bufferLength; i++) energy += freq[i];
        energy /= bufferLength * 255; // 0.0 to 1.0
      }

      // Motion Blur - Fade to dark surface background (Dark mode friendly)
      // rgba(4, 14, 33) is Vibrant Tech surface
      ctx.fillStyle = `rgba(4, 14, 33, ${0.25 - (energy * 0.15)})`; 
      ctx.fillRect(0, 0, width, height);

      if (!freq || freq.length === 0) {
        requestRef.current = requestAnimationFrame(draw);
        return;
      }

      // 1. Draw Liquid Spectrum (Bezier Curve)
      ctx.beginPath();
      ctx.moveTo(0, height);

      const sliceWidth = width / (bufferLength - 1);
      
      // Points for the spline
      const points = [];
      for (let i = 0; i < bufferLength; i++) {
        // Interpolate for smoother fluid motion
        smoothedFreq[i] += (freq[i] - smoothedFreq[i]) * 0.3; // 0.3 is the viscosity/smoothing factor
        
        const percent = smoothedFreq[i] / 255;
        const barHeight = percent * height * 0.9; // 90% max height
        
        points.push({
          x: i * sliceWidth,
          y: height - barHeight
        });
      }

      // Generate smooth curves between points
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i];
        const p2 = points[i + 1];
        // Control points for cubic bezier (horizontal tangents)
        const cp1x = p1.x + (p2.x - p1.x) / 2;
        const cp1y = p1.y;
        const cp2x = p1.x + (p2.x - p1.x) / 2;
        const cp2y = p2.y;
        
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      }
      
      // Close path to fill
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();

      // Plasma Gradient Fill
      const gradient = ctx.createLinearGradient(0, height, 0, 0);
      gradient.addColorStop(0, 'rgba(123, 209, 250, 0.05)'); // Sky Blue fade
      gradient.addColorStop(0.5, 'rgba(123, 209, 250, 0.3)'); 
      gradient.addColorStop(1, 'rgba(192, 129, 255, 0.6)'); // Violet high peaks

      ctx.fillStyle = gradient;
      ctx.fill();

      // Glowing Edge Line
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i];
        const p2 = points[i + 1];
        const cp1x = p1.x + (p2.x - p1.x) / 2;
        const cp1y = p1.y;
        const cp2x = p1.x + (p2.x - p1.x) / 2;
        const cp2y = p2.y;
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      }

      ctx.lineWidth = 3;
      // Change edge color based on energy (Sky Blue to Violet)
      ctx.strokeStyle = `rgba(${123 + (192-123)*energy}, ${209 + (129-209)*energy}, ${250 + (255-250)*energy}, 0.9)`;
      
      // Intense Glow
      ctx.shadowBlur = 15 + (energy * 20);
      ctx.shadowColor = ctx.strokeStyle;
      ctx.stroke();
      ctx.shadowBlur = 0; // reset

      // 2. Draw Subtle Oscilloscope (Time Domain Wave) behind/over
      ctx.beginPath();
      const timeSlice = width / bufferLength;
      let tx = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = time[i] / 128.0; // 0-2 (1 is center)
        const ty = (v * height) / 2;

        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
        tx += timeSlice;
      }

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.stroke();

      requestRef.current = requestAnimationFrame(draw);
    };

    requestRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(requestRef.current);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, []);

  return (
    <div className="w-full h-37.5 md:h-50 relative rounded-(--radius-md) border border-white/5 bg-surface-container-lowest overflow-hidden shadow-[inset_0_0_30px_rgba(0,0,0,0.8)]">
      <canvas 
        ref={canvasRef} 
        className="absolute inset-0 w-full h-full mix-blend-screen"
      />
      <div className="absolute top-2 left-2 font-mono text-[8px] text-(--color-dim) tracking-widest uppercase px-2 py-1 bg-black/60 rounded border border-white/5 backdrop-blur-sm z-10">
        Plasma Liquid EQ
      </div>
    </div>
  );
}
