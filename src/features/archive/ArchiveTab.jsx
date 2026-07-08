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
    <div className="w-full flex flex-col items-center gap-6 max-w-5xl mx-auto animate-in fade-in duration-300 pt-6">
      
      {/* Background Decor */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden flex items-center justify-center opacity-10">
        <div className="w-125 h-125 bg-(--color-accent) rounded-full blur-[150px] absolute mix-blend-screen transform"></div>
      </div>

      <div className="relative z-10 w-full max-w-2xl glass-l2 rounded-(--radius-xl) p-6 md:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.5)] flex flex-col gap-6">
        
        {/* Panel Header */}
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <div>
            <h1 className="font-display text-2xl text-white flex items-center gap-3 font-black drop-shadow-[0_0_8px_var(--color-accent-glow)] uppercase tracking-tighter">
              <Upload className="w-6 h-6 text-(--color-accent)" />
              ARCHIVE
            </h1>
            <p className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-widest mt-1">Local File Uplink</p>
          </div>
        </div>
        
        {/* Upload Zone */}
        <div className="flex flex-col items-center justify-center py-12 px-6 border-2 border-dashed border-white/10 rounded-lg bg-black/20 hover:bg-black/40 hover:border-(--color-accent)/30 transition-all duration-300">
          <Upload className="w-12 h-12 text-(--color-dim) mb-4 opacity-50" />
          <p className="font-body text-sm text-(--color-dim) text-center max-w-sm mb-6 leading-relaxed">
            Drop your audio files here to process through the GQUALIZE core.
          </p>
          
          <label className="relative inline-block cursor-pointer">
            <input 
              type="file" 
              accept="audio/*" 
              className="sr-only peer" 
              onChange={handleFileUpload}
            />
            <div className="px-8 py-3 bg-white/5 border border-(--color-accent)/30 text-(--color-accent) font-mono text-[10px] font-bold uppercase tracking-widest rounded-lg hover:bg-(--color-accent)/10 hover:shadow-[0_0_15px_rgba(123,209,250,0.3)] hover:scale-[1.02] active:scale-[0.98] transition-all duration-300">
              Select Audio File
            </div>
          </label>
          
          <span className="font-mono text-[8px] text-(--color-dim)/40 uppercase tracking-widest mt-6">
            Supported: WAV, MP3, FLAC
          </span>
        </div>

      </div>
    </div>
  );
}
