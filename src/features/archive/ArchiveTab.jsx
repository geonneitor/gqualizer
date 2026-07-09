import React from 'react';
import { useAudioStore } from '../../store/useAudioStore';
import { getAudioEngineInstance } from '../../audio/AudioEngine';
import { Upload, Info, Music, FolderDown, Zap } from 'lucide-react';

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

        {/* Onboarding & Instructions (Beta) */}
        <div className="flex flex-col md:flex-row gap-4 mt-2">
          {/* Instructions */}
          <div className="flex-1 bg-white/5 rounded-lg p-5 border border-white/5 shadow-inner">
            <h2 className="font-mono text-[10px] text-(--color-accent) uppercase tracking-widest mb-3 flex items-center gap-2">
              <Info className="w-4 h-4" />
              Gestión de Playlists (Beta)
            </h2>
            <ul className="space-y-3 font-body text-xs text-(--color-dim)/80 leading-relaxed">
              <li className="flex items-start gap-2">
                <FolderDown className="w-4 h-4 shrink-0 text-(--color-dim)/50 mt-0.5" />
                <span>Por ahora, la forma más rápida de escuchar es arrastrando directamente los archivos a esta ventana (Drag & Drop).</span>
              </li>
              <li className="flex items-start gap-2">
                <Music className="w-4 h-4 shrink-0 text-(--color-dim)/50 mt-0.5" />
                <span>La IA aprenderá automáticamente de lo que escuches y guardará los perfiles de ecualización en tu Memoria Local.</span>
              </li>
            </ul>
          </div>
          
          {/* V1 Roadmap Banner */}
          <div className="flex-1 rounded-lg p-5 border border-(--color-tertiary)/30 bg-(--color-tertiary)/5 relative overflow-hidden shadow-inner">
            <div className="absolute top-0 right-0 px-2 py-0.5 bg-(--color-tertiary)/80 text-black font-mono text-[8px] font-bold tracking-widest uppercase rounded-bl-lg">
              Coming Soon V1
            </div>
            <h2 className="font-mono text-[10px] text-(--color-tertiary) uppercase tracking-widest mb-3 flex items-center gap-2">
              <Zap className="w-4 h-4" />
              Descarga Automática
            </h2>
            <p className="font-body text-[11px] text-(--color-dim)/80 leading-relaxed mt-2">
              En la versión 1.0 (App Nativa Tauri), podrás <strong>pegar links de YouTube o Spotify</strong>. 
              GQUALIZE descargará y organizará las playlists completas por ti, de forma automática y gratis usando tu CPU.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
