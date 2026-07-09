import React, { useState } from 'react';
import { useAudioEngine } from '../../audio/useAudioEngine';
import { useAudioStore } from '../../store/useAudioStore';
import { Wand2 } from 'lucide-react';
import SpatialPad from '../../components/ui/SpatialPad';

function LinearSlider({ label, value, onChange, disabled }) {
  return (
    <div className={`flex flex-col gap-2 p-3 glass-l2 rounded-xl transition-opacity duration-300 ${disabled ? 'opacity-30 pointer-events-none' : 'hover:bg-white/5'}`}>
      <div className="flex justify-between items-center">
        <span className="font-mono text-[10px] text-white uppercase tracking-widest">{label}</span>
        <span className="font-mono text-[10px] text-(--color-accent) drop-shadow-[0_0_5px_var(--color-accent)]">{Math.round(value * 100)}%</span>
      </div>
      <input 
        type="range" 
        min="0" max="1" step="0.01" 
        value={value} 
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-(--color-accent) h-1 bg-black/40 rounded-full appearance-none cursor-pointer outline-none shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)] transition-all"
        style={{
          // Minimalist custom track glow
          boxShadow: '0 0 10px rgba(var(--color-accent-rgb, 0, 212, 255), 0.2)'
        }}
      />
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

  const handleSliderChange = (param, val) => {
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
      
      {/* Subtle Background Decor */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden flex items-center justify-center opacity-10">
        <div className="w-150 h-150 rounded-full blur-[150px] absolute mix-blend-screen bg-linear-to-br from-cyan-500/20 to-blue-600/20"></div>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-white/5 pb-4 relative z-10 text-left">
        <div className="flex items-center gap-3">
          <Wand2 className="w-8 h-8 text-(--color-tertiary)" />
          <h2 className="font-display text-2xl md:text-3xl text-white tracking-tighter font-black uppercase drop-shadow-md">
            Alchemy Mastering
          </h2>
        </div>
        <p className="font-body text-xs text-(--color-dim) max-w-2xl leading-relaxed mt-1">
          Motor Atmos espacial y acondicionamiento paramétrico avanzado.
        </p>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10 w-full mt-4">
        
        {/* Left Column: Spatial Atmos Pad */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-2 h-2 rounded-full bg-(--color-accent) animate-pulse shadow-[0_0_8px_var(--color-accent)]"></div>
            <h3 className="font-mono text-xs text-white uppercase tracking-widest">Motor Espacial (Atmos)</h3>
          </div>
          <div className="glass-l2 rounded-3xl p-6 shadow-2xl flex-1 flex flex-col justify-center border border-white/5">
            <SpatialPad />
          </div>
        </div>

        {/* Right Column: Clean Sliders */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-2 h-2 rounded-full bg-white/50"></div>
            <h3 className="font-mono text-xs text-white uppercase tracking-widest">Procesamiento de Señal</h3>
          </div>
          
          <div className="flex flex-col gap-3">
            <LinearSlider label="Stereo Width" value={mastering.width} onChange={(v) => handleSliderChange('width', v)} disabled={isBypassed} />
            <LinearSlider label="Tube Warmth" value={mastering.warmth} onChange={(v) => handleSliderChange('warmth', v)} disabled={isBypassed} />
            <LinearSlider label="Air (Exciter)" value={mastering.air} onChange={(v) => handleSliderChange('air', v)} disabled={isBypassed} />
            <LinearSlider label="Sub Drive" value={mastering.subDrive} onChange={(v) => handleSliderChange('subDrive', v)} disabled={isBypassed} />
            <LinearSlider label="Clarity (Room)" value={mastering.space} onChange={(v) => handleSliderChange('space', v)} disabled={isBypassed} />
            <LinearSlider label="Punch (Transient)" value={mastering.punch} onChange={(v) => handleSliderChange('punch', v)} disabled={isBypassed} />
          </div>
        </div>

      </div>

      {/* Global Control Strip */}
      <div className="mt-4 glass-l2 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 relative z-10 border border-white/5">
        <div className="flex items-center gap-4 text-left">
          <div className="flex flex-col">
            <span className="font-mono text-[10px] text-(--color-dim)/70 uppercase tracking-wider">Master Bypass</span>
            <label className="relative inline-flex items-center cursor-pointer mt-1.5">
              <input type="checkbox" checked={isBypassed} onChange={handleBypass} className="sr-only peer" />
              <div className="w-11 h-6 bg-black/40 rounded-full peer peer-focus:ring-0 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-(--color-accent) shadow-[inset_0_2px_5px_rgba(0,0,0,0.5)]"></div>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={handleReset}
            disabled={isBypassed}
            className="px-6 py-2 bg-white/5 text-(--color-dim) border border-white/10 hover:bg-white/10 hover:text-white rounded-lg font-mono text-[10px] font-bold uppercase tracking-wider transition-all disabled:opacity-30 cursor-pointer active:scale-95"
          >
            Reset
          </button>
        </div>
      </div>

    </div>
  );
}
