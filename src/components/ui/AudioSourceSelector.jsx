import React, { useRef } from 'react';
import { Upload, MonitorUp, Mic, StopCircle } from 'lucide-react';
import { useVisualizerAudioStore } from '../../store/useVisualizerAudioStore';

export default function AudioSourceSelector() {
  const fileInputRef = useRef(null);
  const { isPlaying, audioSourceType, playFromFile, playFromSystem, playFromMic, stopAudio } = useVisualizerAudioStore();

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      playFromFile(file);
    }
  };

  return (
    <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-black/40 backdrop-blur-md border border-white/10 p-2 rounded-2xl z-50">
      
      {/* File Upload Button */}
      <button 
        onClick={() => fileInputRef.current?.click()}
        className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all ${
          audioSourceType === 'file' 
            ? 'bg-white/20 text-white shadow-[0_0_15px_rgba(255,255,255,0.2)]' 
            : 'text-white/60 hover:text-white hover:bg-white/10'
        }`}
        title="Upload Audio File (WAV, FLAC, MP3)"
      >
        <Upload size={18} />
        <span className="text-sm font-medium">Archivo</span>
      </button>
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileUpload} 
        className="hidden" 
        accept="audio/*" 
      />

      {/* System Audio Button (Screen Share) */}
      <button 
        onClick={playFromSystem}
        className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all ${
          audioSourceType === 'system' 
            ? 'bg-blue-500/30 text-blue-200 shadow-[0_0_15px_rgba(59,130,246,0.3)]' 
            : 'text-white/60 hover:text-blue-200 hover:bg-blue-500/20'
        }`}
        title="Capture System/Tab Audio (Spotify, YouTube)"
      >
        <MonitorUp size={18} />
        <span className="text-sm font-medium">Sistema</span>
      </button>

      {/* Microphone Button */}
      <button 
        onClick={playFromMic}
        className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all ${
          audioSourceType === 'mic' 
            ? 'bg-red-500/30 text-red-200 shadow-[0_0_15px_rgba(239,68,68,0.3)]' 
            : 'text-white/60 hover:text-red-200 hover:bg-red-500/20'
        }`}
        title="Microphone Input"
      >
        <Mic size={18} />
        <span className="text-sm font-medium">Micrófono</span>
      </button>

      {/* Stop Button */}
      {isPlaying && (
        <>
          <div className="w-px h-6 bg-white/20 mx-2" />
          <button 
            onClick={stopAudio}
            className="p-2 text-white/60 hover:text-white transition-colors"
            title="Stop Audio"
          >
            <StopCircle size={20} />
          </button>
        </>
      )}

    </div>
  );
}
