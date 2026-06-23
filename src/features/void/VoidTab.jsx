import React from 'react';
import { useAudioStore } from '../../store/useAudioStore';
import { getAudioEngineInstance } from '../../audio/AudioEngine';
import { Play } from 'lucide-react';
import VoidScene from './scene/VoidScene';
import HudPanel from '../../components/ui/HudPanel';
import ThemeSwitcher from './visualizers/ThemeSwitcher';

export default function VoidTab({ activeTab }) {
  const isPlaying = useAudioStore(s => s.isPlaying);
  const isZenMode = useAudioStore(s => s.isZenMode);
  const setZenMode = useAudioStore(s => s.setZenMode);

  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isZenMode) {
        setZenMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZenMode, setZenMode]);

  const togglePlay = () => {
    const engine = getAudioEngineInstance();
    if (isPlaying) {
      engine.pause();
    } else {
      engine.play();
    }
  };

  return (
    <div
      onDoubleClick={() => setZenMode(true)}
      className={isZenMode
        ? "fixed inset-0 w-screen h-screen z-9999 bg-transparent cursor-pointer"
        : "w-full max-w-5xl aspect-video rounded-(--radius-xl) border-white/5 relative overflow-hidden group transition-all duration-300 cursor-pointer bg-transparent"
      }
    >
      <div className="absolute inset-0 z-0 pointer-events-auto">
        <React.Suspense fallback={null}>
          <VoidScene activeTab={activeTab} />
        </React.Suspense>
      </div>

      <HudPanel />

      {isZenMode ? (
        <div className="absolute top-4 right-4 font-mono text-[10px] text-white/30 uppercase tracking-widest pointer-events-none animate-pulse z-50">
          ESC to exit Zen Mode
        </div>
      ) : (
        <>
          {!isPlaying && (
            <div className="absolute inset-0 flex items-center justify-center bg-transparent transition-all duration-300 z-20">
              <button
                onClick={togglePlay}
                className="w-20 h-20 rounded-full bg-(--color-accent)/80 text-black border border-white/20 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-[0_0_30px_var(--color-accent-glow)] cursor-pointer backdrop-blur-md"
                title="Initiate Sequence"
              >
                <Play className="w-8 h-8 fill-current translate-x-0.5" />
              </button>
            </div>
          )}
          {/* Floating theme switcher — only in non-Zen VOID */}
          <ThemeSwitcher />
        </>
      )}
    </div>
  );
}
