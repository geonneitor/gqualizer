import React from 'react';
import { useAudioStore } from '../../store/useAudioStore';
import { getAudioEngineInstance } from '../../audio/AudioEngine';
import { Upload } from 'lucide-react';

export default function ArchiveTab() {
  const setFile = useAudioStore(s => s.setFile);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const engine = getAudioEngineInstance();
    await engine.loadFile(file);
    setFile(file.name, engine.getDuration());
    engine.play();
  };

  return (
    <div className="flex flex-col items-center justify-center h-full text-white w-full animate-in fade-in duration-300 pt-6">
      
      {/* Background Decor */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden flex items-center justify-center opacity-10">
        <div className="w-125 h-125 bg-(--color-accent) rounded-full blur-[150px] absolute mix-blend-screen transform"></div>
      </div>

      <div className="relative z-10 glass-l2 p-12 rounded-(--radius-xl) flex flex-col items-center max-w-md w-full shadow-[0_20px_50px_rgba(0,0,0,0.6)] border-white/10">
        <Upload className="w-16 h-16 text-(--color-accent) mb-6 drop-shadow-[0_0_12px_var(--color-accent-glow)]" />
        
        <h2 className="font-display text-2xl text-white mb-2 font-black uppercase tracking-tighter drop-shadow-[0_0_8px_var(--color-accent-glow)]">
          GQUALIZE Archive
        </h2>
        <p className="text-(--color-dim)/70 text-center mb-8 font-body text-xs leading-relaxed">
          Upload local audio files to the GQUALIZE core. Supported formats: WAV, MP3, FLAC.
        </p>
        
        <label className="w-full relative inline-block">
          <input 
            type="file" 
            accept="audio/*" 
            className="sr-only peer" 
            onChange={handleFileUpload}
          />
          <div className="w-full bg-linear-to-r from-(--color-accent) to-(--color-tertiary) text-black font-mono text-xs font-bold py-4 rounded-lg shadow-[0_0_20px_var(--color-accent-glow)] hover:shadow-[0_0_30px_rgba(192,129,255,0.4)] hover:scale-[1.02] active:scale-[0.98] transition-all duration-300 flex items-center justify-center cursor-pointer uppercase tracking-widest text-center select-none">
            Select Audio File
          </div>
        </label>
      </div>
    </div>
  );
}
