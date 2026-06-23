import React, { useState } from 'react';
import { EqSlider } from './EqSlider';
import { useAudioEngine } from '../../audio/useAudioEngine';
import { useAudioStore } from '../../store/useAudioStore';
import { Sliders } from 'lucide-react';
import { CanvasVisualizer } from './CanvasVisualizer';

const FREQUENCIES = ['31Hz', '62Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'];

export function SpectraTab() {
  const { engine, isReady } = useAudioEngine();
  const eqGains = useAudioStore(s => s.eqGains);
  const setEQGain = useAudioStore(s => s.setEQGain);
  const setEQGains = useAudioStore(s => s.setEQGains);
  const resetEQGains = useAudioStore(s => s.resetEQGains);
  const volume = useAudioStore(s => s.volume);
  const globalTemperature = useAudioStore(s => s.globalTemperature) || 0;
  
  const [isBypassed, setIsBypassed] = useState(false);
  const [bypassGains, setBypassGains] = useState(new Array(10).fill(0));

  const handleGainChange = (index, db) => {
    if (isBypassed) return;
    setEQGain(index, db);
    if (isReady && engine) {
      engine.setEQGain(index, db);
    }
  };

  const handleReset = () => {
    if (isBypassed) return;
    resetEQGains();
    if (isReady && engine) {
      for (let i = 0; i < 10; i++) {
        engine.setEQGain(i, 0);
      }
    }
  };

  const handleBypass = () => {
    if (isBypassed) {
      setEQGains(bypassGains);
      if (isReady && engine) {
        for (let i = 0; i < 10; i++) {
          engine.setEQGain(i, bypassGains[i]);
        }
      }
      setIsBypassed(false);
    } else {
      setBypassGains([...eqGains]);
      const zeroGains = new Array(10).fill(0);
      setEQGains(zeroGains);
      if (isReady && engine) {
        for (let i = 0; i < 10; i++) {
          engine.setEQGain(i, 0);
        }
      }
      setIsBypassed(true);
    }
  };

  return (
    <div className="w-full flex flex-col gap-6 max-w-5xl mx-auto animate-in fade-in duration-300 pt-6">
      
      {/* Background neon glows */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden flex items-center justify-center opacity-10">
        <div className="w-175 h-175 bg-(--color-accent) rounded-full blur-[150px] absolute mix-blend-screen transform -translate-x-1/4"></div>
        <div className="w-125 h-125 bg-(--color-tertiary) rounded-full blur-[120px] absolute mix-blend-screen transform translate-x-1/4"></div>
      </div>

      {/* EQ Panel Glass Card */}
      <div className="relative z-10 w-full glass-l2 rounded-(--radius-xl) p-6 md:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.5)] flex flex-col gap-6">
        
        {/* Panel Header */}
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <div>
            <h1 className="font-display text-2xl text-white flex items-center gap-3 font-black drop-shadow-[0_0_8px_var(--color-accent-glow)] uppercase tracking-tighter">
              <Sliders className="w-6 h-6 text-(--color-accent)" />
              SPECTRA EQ
            </h1>
            <p className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-widest mt-1">10-Band Mastering Equalizer</p>
          </div>
          
          <div className="flex gap-3 items-center">
            <button 
              onClick={handleBypass}
              className={`w-12 h-8 rounded border flex items-center justify-center font-mono text-[10px] font-bold tracking-widest transition-all duration-300 cursor-pointer ${
                isBypassed 
                  ? 'bg-(--color-tertiary) text-white border-(--color-tertiary) shadow-[0_0_15px_rgba(192,129,255,0.4)]' 
                  : 'bg-white/5 border-white/10 text-(--color-accent) hover:bg-white/10'
              }`}
              title="Bypass EQ"
            >
              BYP
            </button>
            <button 
              onClick={handleReset}
              disabled={isBypassed}
              className="w-12 h-8 rounded bg-white/5 border border-white/10 flex items-center justify-center text-(--color-tertiary) hover:bg-(--color-tertiary)/15 disabled:opacity-30 disabled:pointer-events-none transition-all duration-300 font-mono text-[10px] font-bold tracking-widest cursor-pointer"
              title="Reset EQ Bands"
            >
              RST
            </button>
          </div>
        </div>

        {/* Real-time Visualizer */}
        <CanvasVisualizer />

        {/* EQ Bands Container */}
        <div className="flex justify-between items-end gap-2 relative py-4 overflow-x-auto select-none scrollbar-thin">
          
          {/* dB Scale Left */}
          <div className="flex flex-col justify-between h-75 text-(--color-dim)/50 font-mono text-[10px] text-right pr-3 select-none pb-12.5">
            <span>+12</span>
            <span>+6</span>
            <span className="text-(--color-accent) font-bold">0</span>
            <span>-6</span>
            <span>-12</span>
          </div>

          {/* Central 0dB Line Reference (Behind sliders) */}
          <div className="absolute left-12 right-12 top-37.5 h-px bg-white/10 pointer-events-none z-0"></div>

          {/* The Sliders */}
          <div className="flex grow justify-around items-end gap-1 md:gap-2">
            {FREQUENCIES.map((freq, index) => (
              <EqSlider
                key={freq}
                bandIndex={index}
                gainDb={eqGains[index]}
                frequency={freq}
                onChange={handleGainChange}
                isBypassed={isBypassed}
              />
            ))}
          </div>

          {/* dB Scale Right */}
          <div className="hidden md:flex flex-col justify-between h-75 text-(--color-dim)/50 font-mono text-[10px] text-left pl-3 select-none pb-12.5">
            <span>+12</span>
            <span>+6</span>
            <span className="text-(--color-accent) font-bold">0</span>
            <span>-6</span>
            <span>-12</span>
          </div>

        </div>

        {/* Global Output Info Strip */}
        <div className="flex justify-between items-center border-t border-white/10 pt-4 mt-2 flex-wrap gap-4">
          <div className="flex items-center gap-6">
            <div className="flex flex-col">
              <span className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-widest">Master Volume</span>
              <span className="text-base text-(--color-accent) font-mono font-bold mt-1">
                {(volume * 100).toFixed(0)}%
              </span>
            </div>
            <div className="h-8 w-px bg-white/10"></div>
            <div className="flex flex-col">
              <span className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-widest">Phase Mode</span>
              <span className="text-base text-(--color-tertiary) font-mono font-bold mt-1">Linear</span>
            </div>
          </div>
          
          {/* Output Level Reacting to Audio Energy */}
          <div className="w-full md:w-64 h-8 bg-black/60 rounded overflow-hidden relative border border-white/10 flex items-center">
            <div 
              className="h-full bg-linear-to-r from-(--color-accent)/50 to-(--color-tertiary)/50 transition-all duration-100"
              style={{ width: `${Math.min(100, Math.max(5, globalTemperature * 150))}%` }}
            ></div>
            <div className="absolute inset-0 flex items-center justify-center font-mono text-[8px] uppercase tracking-widest text-white mix-blend-difference">
              Output Level
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
