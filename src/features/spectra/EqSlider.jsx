import React, { useRef, useState, useEffect } from 'react';
import { motion } from 'framer-motion';

export function EqSlider({ bandIndex, gainDb = 0, frequency, onChange, isBypassed = false }) {
  const containerRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  // Normalize gain from [-12, +12] to [0, 100]% for the active fill height
  // (gain + 12) / 24 * 100
  const fillPercent = ((gainDb + 12) / 24) * 100;
  
  // For the thumb, 0% is +12dB (top), 100% is -12dB (bottom)
  const thumbTopPercent = 100 - fillPercent;

  const isPositive = gainDb > 0;
  const isNegative = gainDb < 0;
  const isSnapped = gainDb === 0;

  // Calculate value colors dynamically
  let valueClass = "text-white";
  if (!isBypassed) {
    if (isPositive) valueClass = "text-(--color-accent) font-bold drop-shadow-[0_0_6px_var(--color-accent-glow)]";
    if (isNegative) valueClass = "text-(--color-tertiary) font-bold";
    if (isSnapped) valueClass = "text-white font-bold drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]";
  } else {
    valueClass = "text-(--color-dim)/50";
  }

  const updateGainFromPointer = (clientY) => {
    if (!containerRef.current || isBypassed) return;
    const rect = containerRef.current.getBoundingClientRect();
    
    // Clamp Y to the container height
    let y = clientY - rect.top;
    y = Math.max(0, Math.min(rect.height, y));
    
    // Map Y [0, height] to dB [+12, -12]
    let newGain = 12 - (y / rect.height) * 24;
    
    // Magnetic Snap Logic (Gestos UI)
    // If the user drags within 1.0dB of 0, snap it to exactly 0.
    if (Math.abs(newGain) < 1.0) {
      newGain = 0;
    }

    // Round to 1 decimal
    newGain = Math.round(newGain * 10) / 10;
    
    onChange(bandIndex, newGain);
  };

  const handlePointerDown = (e) => {
    if (isBypassed) return;
    e.preventDefault();
    setIsDragging(true);
    updateGainFromPointer(e.clientY);
  };

  // Global pointer move to continue tracking even if mouse leaves the slider area
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (isDragging) {
        updateGainFromPointer(e.clientY);
      }
    };
    
    const handlePointerUp = () => {
      if (isDragging) {
        setIsDragging(false);
      }
    };

    if (isDragging) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging, isBypassed]);

  return (
    <div className={`flex flex-col items-center gap-4 z-10 w-12 shrink-0 transition-opacity duration-300 ${isBypassed ? 'opacity-40 grayscale' : 'opacity-100'}`}>
      
      {/* Slider Wrapper */}
      <div 
        ref={containerRef}
        className="relative h-75 w-12 flex justify-center cursor-pointer touch-none group"
        onPointerDown={handlePointerDown}
      >
        
        {/* Glass Track */}
        <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-2 bg-white/5 border border-white/10 rounded-full pointer-events-none"></div>
        
        {/* Active Fill from Center (0dB) */}
        <motion.div 
          className={`absolute left-1/2 -translate-x-1/2 w-2 pointer-events-none ${isBypassed ? 'bg-white/20' : 'bg-(--color-accent) shadow-[0_0_8px_var(--color-accent-glow)]'}`}
          animate={{
            bottom: gainDb >= 0 ? '50%' : `${fillPercent}%`,
            top: gainDb >= 0 ? `${100 - fillPercent}%` : '50%',
            backgroundColor: isBypassed 
              ? 'rgba(255,255,255,0.2)' 
              : isSnapped 
                ? '#ffffff' 
                : isNegative 
                  ? 'var(--color-tertiary)' 
                  : 'var(--color-accent)',
            boxShadow: isBypassed || isSnapped
              ? 'none'
              : isNegative
                ? '0 0 8px rgba(192,129,255,0.6)'
                : '0 0 8px var(--color-accent-glow)'
          }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
        />

        {/* 0dB Reference Line */}
        <div className={`absolute top-1/2 -left-2 -right-2 h-px pointer-events-none transition-colors duration-300 ${isSnapped && !isBypassed ? 'bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]' : 'bg-white/20'}`}></div>

        {/* Console Fader Thumb Handle (Glowing) */}
        <motion.div 
          className={`absolute left-1/2 -translate-x-1/2 w-12 h-6 rounded border-2 pointer-events-none z-10 ${
            isBypassed 
              ? 'bg-zinc-700 border-zinc-900 shadow-none' 
              : isSnapped
                ? 'bg-white border-white shadow-[0_0_20px_rgba(255,255,255,0.6)]'
                : 'bg-(--color-accent) border-(--color-background) shadow-[0_0_15px_var(--color-accent-glow)]'
          }`}
          animate={{ 
            top: `calc(${thumbTopPercent}% - 12px)`,
            scale: isDragging ? 1.1 : 1.0,
            backgroundColor: isBypassed 
              ? '#3f3f46' 
              : isSnapped 
                ? '#ffffff' 
                : isNegative 
                  ? 'var(--color-tertiary)' 
                  : 'var(--color-accent)'
          }}
          transition={{ type: "spring", stiffness: 500, damping: 35, mass: 0.5 }}
        >
          {/* Fader center grip indicator line */}
          <div className="w-full h-0.5 bg-(--color-background)/60 absolute top-1/2 -translate-y-1/2"></div>
        </motion.div>

        {/* Hover Hint for Drag Area */}
        <div className="absolute inset-0 w-full h-full bg-white/0 group-hover:bg-white/5 rounded-md transition-colors pointer-events-none"></div>

      </div>

      {/* Label and Readout */}
      <div className="flex flex-col items-center gap-1.5 mt-1 pointer-events-none">
        <span className="font-mono text-[11px] text-(--color-dim)">{frequency}</span>
        <motion.div 
          animate={{
            scale: isSnapped && !isBypassed ? 1.1 : 1.0,
          }}
          className={`px-2 py-1 bg-white/5 rounded text-[11px] font-mono border border-white/10 w-12 text-center select-none ${valueClass}`}
        >
          {gainDb > 0 ? '+' : ''}{gainDb.toFixed(1)}
        </motion.div>
      </div>

    </div>
  );
}
