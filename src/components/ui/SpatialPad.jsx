import React, { useState, useRef, useEffect } from 'react';
import { getAudioEngineInstance } from '../../audio/AudioEngine';

export default function SpatialPad() {
  const padRef = useRef(null);
  
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 });
  const [isDragging, setIsDragging] = useState(false);
  const [trail, setTrail] = useState([]);
  const animationRef = useRef(null);
  
  // Track trail points in a ref to avoid stale closures in RAF
  const trailPointsRef = useRef([]);

  useEffect(() => {
    const engine = getAudioEngineInstance();
    if (engine && engine.isInitialized) {
      // Map X (0-1) to -8 to 8 (Left/Right)
      const x = (pos.x - 0.5) * 16;
      // Map Y (0-1) to -8 to 8 (Front/Back). WebAudio: -Z is front.
      const z = (pos.y - 0.5) * 16;
      
      engine.setSpatialPosition(x, 0, z);
    }
  }, [pos]);

  // Trail animation loop
  useEffect(() => {
    const updateTrail = () => {
      const now = Date.now();
      const newTrail = trailPointsRef.current.filter(p => now - p.t < 500);
      if (newTrail.length !== trailPointsRef.current.length) {
        trailPointsRef.current = newTrail;
        setTrail([...newTrail]);
      }
      animationRef.current = requestAnimationFrame(updateTrail);
    };
    animationRef.current = requestAnimationFrame(updateTrail);
    return () => cancelAnimationFrame(animationRef.current);
  }, []);

  const handlePointer = (e) => {
    if (!padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    let x = (e.clientX - rect.left) / rect.width;
    let y = (e.clientY - rect.top) / rect.height;
    
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));

    const newPoint = { x, y, t: Date.now() };
    trailPointsRef.current = [...trailPointsRef.current.slice(-8), newPoint];
    setTrail([...trailPointsRef.current]);
    setPos({ x, y });
  };

  const handlePointerDown = (e) => {
    setIsDragging(true);
    handlePointer(e);
    e.target.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (isDragging) handlePointer(e);
  };

  const handlePointerUp = (e) => {
    setIsDragging(false);
    e.target.releasePointerCapture(e.pointerId);
  };

  const handleDoubleClick = () => {
    setPos({ x: 0.5, y: 0.5 });
  };

  // Color theme: Cyan / Spatial
  const orbColor = '0, 212, 255'; 

  return (
    <div className="w-full max-w-sm mx-auto flex flex-col items-center gap-4">
      <div className="font-mono text-[10px] text-(--color-dim) tracking-widest uppercase mb-2">Adelante</div>
      
      <div className="flex items-center justify-between w-full">
        <div className="font-mono text-[10px] text-(--color-dim) tracking-widest uppercase -rotate-90 origin-right translate-x-4">Izquierda</div>
        
        <div 
          className="relative w-64 h-64 bg-black/40 rounded-3xl border border-white/10 shadow-[inset_0_10px_30px_rgba(0,0,0,0.8)] overflow-hidden cursor-crosshair touch-none"
          ref={padRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
        >
          {/* Grid lines */}
          <div className="absolute inset-0 pointer-events-none opacity-20">
            <div className="absolute top-1/2 left-0 right-0 h-px bg-white"></div>
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white"></div>
            <div className="absolute inset-0 border-2 border-white/30 rounded-3xl m-8"></div>
          </div>

          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-2xl opacity-20 pointer-events-none">👤</div>

          {/* Trail */}
          {trail.map((point, i) => {
            const age = (Date.now() - point.t) / 500;
            const opacity = Math.max(0, (1 - age) * (i / trail.length) * 0.6);
            const size = 8 + i * 2;
            return (
              <div
                key={point.t}
                className="absolute rounded-full pointer-events-none -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${point.x * 100}%`,
                  top: `${point.y * 100}%`,
                  width: size,
                  height: size,
                  background: `rgba(${orbColor}, ${opacity})`,
                  filter: `blur(${(1 - i / trail.length) * 4}px)`,
                }}
              />
            );
          })}

          {/* Orb */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-100 ease-out"
            style={{
              left: `${pos.x * 100}%`,
              top: `${pos.y * 100}%`,
              width: isDragging ? 32 : 24,
              height: isDragging ? 32 : 24,
              borderRadius: '50%',
              background: `radial-gradient(circle at 35% 35%, white, rgba(${orbColor}, 0.8))`,
              boxShadow: `
                0 0 ${isDragging ? 50 : 25}px rgba(${orbColor}, 0.9),
                0 0 ${isDragging ? 100 : 50}px rgba(${orbColor}, 0.4),
                inset 0 0 10px rgba(255,255,255,0.5)
              `,
            }}
          />
        </div>
        
        <div className="font-mono text-[10px] text-(--color-dim) tracking-widest uppercase rotate-90 origin-left -translate-x-4">Derecha</div>
      </div>

      <div className="font-mono text-[10px] text-(--color-dim) tracking-widest uppercase mt-2">Atrás</div>
      <div className="font-mono text-[8px] text-(--color-accent) uppercase tracking-widest opacity-60">Doble clic para centrar</div>
    </div>
  );
}
