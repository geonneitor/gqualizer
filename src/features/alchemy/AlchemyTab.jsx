import React, { useRef, useState, useEffect } from 'react';
import { useAudioEngine } from '../../audio/useAudioEngine';
import { useAudioStore } from '../../store/useAudioStore';
import { Wand2 } from 'lucide-react';
import { motion, useAnimation } from 'framer-motion';

// Reusable Tactile Rotary Knob with Heated Metal (Tornasol) physics
function Knob({ label, value, onChange, disabled, globalTemperature, defaultValue = 0 }) {
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef(null);
  const controls = useAnimation();

  // Temperature logic for the tornasol effect
  // Base temperature depends on the knob's current value (0 to 1)
  // Audio energy (globalTemperature) adds temporary spikes to the temperature
  const baseTemp = value;
  const spikeTemp = globalTemperature * value * 0.5; // Only heats up if the knob is actually turned up
  const currentTemperature = Math.min(1.0, baseTemp + spikeTemp);

  // Map temperature to Tornasol Colors (Titanium Heat)
  // 0.0 -> Cool Sky Blue
  // 0.5 -> Violet / Purple
  // 0.8 -> Copper / Orange
  // 1.0 -> White Hot
  
  const getStopColor = (offsetTemp) => {
    const t = Math.min(1.0, Math.max(0, offsetTemp));
    if (t < 0.33) {
      // Blue to Violet
      const ratio = t / 0.33;
      return `rgb(${123 + (192-123)*ratio}, ${209 + (129-209)*ratio}, ${250 + (255-250)*ratio})`;
    } else if (t < 0.66) {
      // Violet to Orange/Red
      const ratio = (t - 0.33) / 0.33;
      return `rgb(${192 + (255-192)*ratio}, ${129 + (113-129)*ratio}, ${255 + (108-255)*ratio})`;
    } else {
      // Orange/Red to White Hot
      const ratio = (t - 0.66) / 0.34;
      return `rgb(${255}, ${113 + (255-113)*ratio}, ${108 + (255-108)*ratio})`;
    }
  };

  const colorStart = getStopColor(currentTemperature - 0.2);
  const colorEnd = getStopColor(currentTemperature + 0.2);
  const glowIntensity = isDragging ? 15 : (5 + currentTemperature * 20);

  // Drag logic
  const handlePointerDown = (e) => {
    if (disabled) return;
    setIsDragging(true);
    e.target.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging || disabled) return;
    
    // Sensitivity: how many pixels to drag for a full 0-1 sweep
    const sensitivity = 200;
    const deltaY = -e.movementY; // Moving up increases value
    
    let newValue = value + (deltaY / sensitivity);
    newValue = Math.max(0, Math.min(1, newValue));
    onChange(newValue);
  };

  const handlePointerUp = (e) => {
    if (isDragging) {
      setIsDragging(false);
      e.target.releasePointerCapture(e.pointerId);
    }
  };

  const handleDoubleClick = () => {
    if (disabled) return;
    onChange(defaultValue);
    // Visual spring feedback for reset
    controls.start({
      scale: [1, 0.9, 1.05, 1],
      transition: { duration: 0.4, type: "spring", stiffness: 400 }
    });
  };

  // Rotation math
  const rotation = -135 + value * 270;
  const circumference = 2 * Math.PI * 45; // Matching r=45 in SVG
  const strokeDashoffset = circumference - (circumference * value);
  const gradientId = `heat-gradient-${label.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <div className={`glass-l2 rounded-xl p-6 flex flex-col items-center justify-center relative overflow-hidden group transition-all duration-300 shadow-2xl ${
      disabled ? 'opacity-30 pointer-events-none grayscale' : 'hover:border-white/20'
    }`}>
      {/* Background Dark Matter Reacting to Heat */}
      <div 
        className="absolute inset-0 transition-opacity duration-300 pointer-events-none"
        style={{
          background: `radial-gradient(circle at center, ${colorEnd} 0%, transparent 70%)`,
          opacity: currentTemperature * 0.15
        }}
      ></div>
      
      <h3 className="font-mono text-[10px] text-white uppercase tracking-widest mb-6 z-10 select-none drop-shadow-md">{label}</h3>
      
      <div className="relative w-32 h-32 flex items-center justify-center z-10">
        
        {/* Rotary SVG Ring */}
        <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none drop-shadow-lg" viewBox="0 0 100 100">
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={colorStart} />
              <stop offset="100%" stopColor={colorEnd} />
            </linearGradient>
          </defs>
          {/* Background Ring Track (Dashed) */}
          <circle 
            cx="50" cy="50" r="45" 
            fill="none" 
            stroke="rgba(255,255,255,0.05)" 
            strokeWidth="6"
            strokeDasharray="2 4"
          />
          {/* Glowing Active Ring Track (Tornasol) */}
          <motion.circle 
            cx="50" cy="50" r="45" 
            fill="none" 
            stroke={`url(#${gradientId})`}
            strokeWidth="6"
            strokeDasharray="2 4"
            animate={{ strokeDashoffset }}
            transition={{ type: "spring", stiffness: 300, damping: 30, mass: 0.5 }}
            style={{ 
              filter: `drop-shadow(0 0 ${glowIntensity}px ${colorEnd})`
            }}
          />
        </svg>
        
        {/* The Dial Knob */}
        <motion.div 
          animate={controls}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          className="w-20 h-20 rounded-full bg-linear-to-br from-white/10 to-black/60 border border-white/10 shadow-[inset_0_2px_5px_rgba(255,255,255,0.1),0_8px_15px_rgba(0,0,0,0.6)] flex items-center justify-center cursor-ns-resize group-hover:border-white/20 transition-colors relative touch-none"
          style={{ transform: `rotate(${rotation}deg)` }} // We use direct inline style for immediate tracking, or framer motion style
        >
          {/* Animated Hardware Rotate Wrapper */}
          <motion.div 
            className="absolute inset-0 rounded-full flex justify-center"
            animate={{ rotate: rotation }}
            transition={{ type: "spring", stiffness: 400, damping: 35, mass: 0.5 }}
          >
            {/* Knob Indicator Line (Tornasol Color) */}
            <div 
              className="w-1.5 h-6 rounded-full absolute top-1"
              style={{
                backgroundColor: colorEnd,
                boxShadow: `0 0 ${glowIntensity}px ${colorEnd}`
              }}
            ></div>
          </motion.div>

          {/* Central Indent */}
          <div className="w-10 h-10 rounded-full bg-black/40 shadow-[inset_0_4px_8px_rgba(0,0,0,0.6)] pointer-events-none flex items-center justify-center">
            {/* Tiny thermal core */}
            <div 
              className="w-2 h-2 rounded-full transition-all duration-75"
              style={{
                backgroundColor: colorEnd,
                opacity: currentTemperature,
                boxShadow: `0 0 ${currentTemperature * 10}px ${colorEnd}`
              }}
            ></div>
          </div>
        </motion.div>
      </div>
      
      <div 
        className="mt-4 font-mono text-sm font-bold z-10 transition-colors duration-300"
        style={{ color: colorEnd, textShadow: `0 0 8px ${colorEnd}` }}
      >
        {Math.round(value * 100)}%
      </div>
    </div>
  );
}

export function AlchemyTab() {
  const { engine, isReady } = useAudioEngine();
  const globalTemperature = useAudioStore(s => s.globalTemperature) || 0;
  
  const mastering = useAudioStore(s => s.mastering) || { width: 0.5, warmth: 0, air: 0, punch: 0.4, subDrive: 0, space: 0.15 };
  const setMastering = useAudioStore(s => s.setMastering);
  
  const [isBypassed, setIsBypassed] = useState(false);
  const [bypassMastering, setBypassMastering] = useState(null);

  const handleKnobChange = (param, val) => {
    if (isBypassed) return;
    
    const updated = {
      ...mastering,
      [param]: parseFloat(val.toFixed(3))
    };
    
    setMastering(updated);
    
    if (isReady && engine) {
      engine.applyMastering(updated);
    }
  };

  const handleReset = () => {
    if (isBypassed) return;
    const defaultMastering = { width: 0.5, warmth: 0, air: 0, punch: 0.4, subDrive: 0, space: 0.15 };
    setMastering(defaultMastering);
    if (isReady && engine) {
      engine.applyMastering(defaultMastering);
    }
  };

  const handleBypass = () => {
    if (isBypassed) {
      setMastering(bypassMastering);
      if (isReady && engine) {
        engine.applyMastering(bypassMastering);
      }
      setIsBypassed(false);
    } else {
      setBypassMastering({ ...mastering });
      const zeroMastering = { width: 0.5, warmth: 0, air: 0, punch: 0, subDrive: 0, space: 0 };
      setMastering(zeroMastering);
      if (isReady && engine) {
        engine.applyMastering(zeroMastering);
      }
      setIsBypassed(true);
    }
  };

  return (
    <div className="w-full flex flex-col gap-6 max-w-5xl mx-auto animate-in fade-in duration-300 pt-6">
      
      {/* Dynamic Background Decor reacting to overall thermal heat */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden flex items-center justify-center opacity-20">
        <div 
          className="w-150 h-150 rounded-full blur-[150px] absolute mix-blend-screen transform -translate-x-1/3 transition-all duration-300"
          style={{ 
            backgroundColor: `rgba(192, 129, 255, ${0.1 + globalTemperature * 0.4})`,
            transform: `translate(-33%, ${Math.sin(globalTemperature * Math.PI) * 20}px) scale(${1 + globalTemperature * 0.1})`
          }}
        ></div>
        <div 
          className="w-125 h-125 rounded-full blur-[120px] absolute mix-blend-screen transform translate-x-1/3 transition-all duration-300"
          style={{ 
            backgroundColor: `rgba(123, 209, 250, ${0.1 + globalTemperature * 0.3})`,
            transform: `translate(33%, ${Math.cos(globalTemperature * Math.PI) * -20}px) scale(${1 + globalTemperature * 0.2})`
          }}
        ></div>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-white/10 pb-4 relative z-10 text-left">
        <div className="flex items-center gap-3">
          <Wand2 className="w-8 h-8 text-(--color-tertiary) drop-shadow-[0_0_8px_var(--color-tertiary)]" />
          <h2 className="font-display text-2xl md:text-3xl text-white tracking-tighter font-black drop-shadow-[0_0_8px_var(--color-accent-glow)] uppercase">
            Alchemy Mastering
          </h2>
        </div>
        <p className="font-body text-xs text-(--color-dim) max-w-2xl leading-relaxed mt-1">
          Advanced psychoacoustic spatialization and harmonic excitation module.
          <br/><span className="text-(--color-accent) font-mono text-[9px] uppercase tracking-widest mt-2 inline-block">Pro Tip: Double-click any knob to reset to center. Watch the metal heat up.</span>
        </p>
      </div>

      {/* Rotary Knobs Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-6 relative z-10 w-full">
        <Knob 
          label="Stereo Width" 
          value={mastering.width} 
          onChange={(v) => handleKnobChange('width', v)} 
          disabled={isBypassed}
          globalTemperature={globalTemperature}
          defaultValue={0.5}
        />
        <Knob 
          label="Warmth" 
          value={mastering.warmth} 
          onChange={(v) => handleKnobChange('warmth', v)} 
          disabled={isBypassed}
          globalTemperature={globalTemperature}
          defaultValue={0}
        />
        <Knob 
          label="Air" 
          value={mastering.air} 
          onChange={(v) => handleKnobChange('air', v)} 
          disabled={isBypassed}
          globalTemperature={globalTemperature}
          defaultValue={0}
        />
        <Knob 
          label="Sub Drive" 
          value={mastering.subDrive} 
          onChange={(v) => handleKnobChange('subDrive', v)} 
          disabled={isBypassed}
          globalTemperature={globalTemperature}
          defaultValue={0}
        />
        <Knob 
          label="Clarity (Haas)" 
          value={mastering.space} 
          onChange={(v) => handleKnobChange('space', v)} 
          disabled={isBypassed}
          globalTemperature={globalTemperature}
          defaultValue={0.15}
        />
        <Knob 
          label="Punch" 
          value={mastering.punch} 
          onChange={(v) => handleKnobChange('punch', v)} 
          disabled={isBypassed}
          globalTemperature={globalTemperature}
          defaultValue={0.4}
        />
      </div>

      {/* Global Control Strip */}
      <div className="mt-6 glass-l2 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 relative z-10 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-4 text-left">
          <div className="flex flex-col">
            <span className="font-mono text-[10px] text-(--color-dim)/70 uppercase tracking-wider">Master Bypass</span>
            <label className="relative inline-flex items-center cursor-pointer mt-1.5">
              <input 
                type="checkbox" 
                checked={isBypassed} 
                onChange={handleBypass} 
                className="sr-only peer" 
              />
              <div className="w-11 h-6 bg-white/10 rounded-full peer peer-focus:ring-0 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zinc-600 shadow-inner"></div>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={handleReset}
            disabled={isBypassed}
            className="px-6 py-2 bg-white/5 text-(--color-tertiary) border border-white/10 hover:bg-(--color-tertiary)/15 rounded-lg font-mono text-[10px] font-bold uppercase tracking-wider transition-all disabled:opacity-30 cursor-pointer shadow-[0_0_10px_rgba(192,129,255,0.1)] hover:shadow-[0_0_20px_rgba(192,129,255,0.3)] active:scale-95"
          >
            Reset All
          </button>
        </div>
      </div>

    </div>
  );
}
