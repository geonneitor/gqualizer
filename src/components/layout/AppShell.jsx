import React, { useEffect, useState, useRef } from 'react';
import {
  Zap,
  BrainCircuit,
  Wand2,
  Archive,
  Play,
  Pause,
  FastForward as FfIcon,
  Eye,
  ListMusic,
  Settings as SettingsIcon,
  Bell,
  Sliders,
  Download,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import AppLogo from '../ui/AppLogo';
import { useAudioStore } from '../../store/useAudioStore';
import { getAudioEngineInstance } from '../../audio/AudioEngine';
import { GlobalAICore } from './GlobalAICore';
import { getActiveTheme } from '../../features/void/themes/themeRegistry';
import { CrossDissolve } from '../../features/void/visualizers/ThemeSwitcher';
import ThemePostFx from '../../features/void/visualizers/ThemePostFx';
import DeviceCalibrationModal from '../ui/DeviceCalibrationModal';

// Global Overheat Blobs Background Component (Isolated to prevent AppShell re-renders)
function GlobalHeatBackground() {
  const temperature = useAudioStore(s => s.globalTemperature) || 0;

  // Map global temperature to colors
  const getHeatColor = (temp, variant) => {
    // Interpolate smoothly from Cold Blue to Magma Red
    // Cold: rgba(0, 212, 255, opacity) -> #00d4ff (Sky Blue)
    // Hot:  rgba(255, 113, 108, opacity) -> var(--theme-hot) (Red)
    const r = Math.round(0 + temp * 255);
    const g = Math.round(212 - temp * 99);
    const b = Math.round(255 - temp * 147);
    
    if (variant === 'accent') {
      return `rgba(${r}, ${g}, ${b}, ${0.15 + temp*0.25})`; 
    } else if (variant === 'tertiary') {
      // Tertiary is slightly offset (e.g. violet when cold, orange when hot)
      const r2 = Math.round(150 + temp * 105);
      const g2 = Math.round(100 + temp * 40);
      const b2 = Math.round(255 - temp * 255);
      return `rgba(${r2}, ${g2}, ${b2}, ${0.15 + temp*0.25})`; 
    }
    // Third blob
    return `rgba(${r}, ${g}, ${b}, ${0.1 + temp * 0.3})`;
  };

  return (
    <div className="fixed inset-0 overflow-hidden z-0 transition-opacity duration-1000 flex items-center justify-center pointer-events-none">
      <motion.div 
        className="absolute w-[50vw] h-[50vw] md:w-[25vw] md:h-[25vw] rounded-full blur-[80px] mix-blend-screen"
        animate={{
          x: ['-2%', '2%', '-1%', '-2%'],
          y: ['-2%', '1%', '2%', '-2%'],
          scale: [1, 1.05, 0.95, 1],
          opacity: [0.7, 1, 0.8, 0.7]
        }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        style={{ backgroundColor: getHeatColor(temperature, 'accent') }}
      />
      <motion.div 
        className="absolute w-[60vw] h-[60vw] md:w-[30vw] md:h-[30vw] rounded-full blur-[100px] mix-blend-screen"
        animate={{
          x: ['2%', '-2%', '1%', '2%'],
          y: ['1%', '-2%', '2%', '1%'],
          scale: [0.95, 1, 1.05, 0.95],
          opacity: [0.6, 0.9, 0.5, 0.6]
        }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        style={{ backgroundColor: getHeatColor(temperature, 'tertiary') }}
      />
      <motion.div 
        className="absolute w-[40vw] h-[40vw] md:w-[20vw] md:h-[20vw] rounded-full blur-[60px] mix-blend-screen"
        animate={{
          x: ['0%', '2%', '-2%', '0%'],
          y: ['2%', '0%', '-2%', '2%'],
          scale: [1, 1.1, 0.9, 1],
          opacity: [0.8, 1, 0.7, 0.8]
        }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        style={{ backgroundColor: getHeatColor(temperature, 'heat') }}
      />
    </div>
  );
}

// Micro-componente para leer la temperatura sin re-renderizar todo el AppShell
function TempDisplay() {
  const temp = useAudioStore(s => s.globalTemperature) || 0;
  return <span className="ml-2 opacity-40">TEMP: {Math.round(temp * 100)}%</span>;
}

export default function AppShell({ children, activeTab, setActiveTab }) {
  const isPlaying = useAudioStore(s => s.isPlaying);
  const volume = useAudioStore(s => s.volume);
  const setVolume = useAudioStore(s => s.setVolume);
  const currentFile = useAudioStore(s => s.currentFile);
  const isZenMode = useAudioStore(s => s.isZenMode);
  const setCalibrationModalOpen = useAudioStore(s => s.setCalibrationModalOpen);
  
  // Selector booleano: Solo re-renderiza AppShell cuando la temperatura CRUZA el 50%
  // Esto previene que el root layout se renderice 20 veces por segundo.
  const isHot = useAudioStore(s => (s.globalTemperature || 0) > 0.5);

  // Active visualizer theme — drives the background canvas and ambient layer.
  // Re-renders AppShell only when the theme id actually changes (not on
  // audio frames or temperature changes).
  const activeVisualizerId = useAudioStore(s => s.activeVisualizer);
  const activeTheme = getActiveTheme(activeVisualizerId);
  const ThemeVisualizer  = activeTheme.Visualizer;
  const ThemeAmbient     = activeTheme.AmbientLayer;

  // Audio reactivity -> CSS custom properties for Mode Identity System
  useEffect(() => {
    if (!isPlaying || isZenMode) return;
    let rafId;
    const engine = getAudioEngineInstance();

    const tick = () => {
      const { freq } = engine.getAnalyserData();
      if (freq?.length) {
        const bass = (freq[0] + freq[1] + freq[2] + freq[3]) / (4 * 255);
        document.documentElement.style.setProperty('--bass-energy', bass.toFixed(3));
        const mid = (freq[4] + freq[5] + freq[6]) / (3 * 255);
        document.documentElement.style.setProperty('--music-energy', mid.toFixed(3));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.documentElement.style.setProperty('--bass-energy', '0');
      document.documentElement.style.setProperty('--music-energy', '0');
    };
  }, [isPlaying, isZenMode]);

  // Set global theme data attribute
  useEffect(() => {
    document.body.dataset.theme = activeVisualizerId;
  }, [activeVisualizerId]);

  // Audio Progress & Media Session (Optimized via direct DOM manipulation)
  const progressContainerRef = useRef(null);
  const progressFillRef = useRef(null);
  const progressThumbRef = useRef(null);
  const isScrubbingRef = useRef(false);

  useEffect(() => {
    const engine = getAudioEngineInstance();
    let rafId;
    
    const updateProgress = () => {
      const cur = engine.getCurrentTime();
      const dur = engine.getDuration();
      const ratio = dur > 0 ? cur / dur : 0;
      
      // Direct DOM manipulation saves 60 React re-renders per second!
      if (!isScrubbingRef.current) {
        if (progressFillRef.current) progressFillRef.current.style.width = `${ratio * 100}%`;
        if (progressThumbRef.current) progressThumbRef.current.style.left = `calc(${ratio * 100}% - 8px)`;
      }
      
      // Update media session position state
      if ('mediaSession' in navigator && dur > 0 && isPlaying) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: 1,
            position: cur
          });
        } catch (e) {} // Ignore if not fully supported
      }
      
      if (isPlaying) {
        rafId = requestAnimationFrame(updateProgress);
      }
    };
    
    if (isPlaying) rafId = requestAnimationFrame(updateProgress);
    else updateProgress(); // Update once when paused
    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }, [isPlaying, currentFile]);

  const togglePlay = () => {
    const engine = getAudioEngineInstance();
    if (isPlaying) {
      engine.pause();
    } else {
      engine.play();
    }
  };

  useEffect(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentFile ? currentFile.replace(/\.[^/.]+$/, "") : 'GQUALIZE Beta',
        artist: 'Local Audio',
      });
      navigator.mediaSession.setActionHandler('play', togglePlay);
      navigator.mediaSession.setActionHandler('pause', togglePlay);
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        const engine = getAudioEngineInstance();
        engine.seek(details.seekTime);
        const dur = engine.getDuration();
        const ratio = dur > 0 ? details.seekTime / dur : 0;
        if (progressFillRef.current) progressFillRef.current.style.width = `${ratio * 100}%`;
        if (progressThumbRef.current) progressThumbRef.current.style.left = `calc(${ratio * 100}% - 8px)`;
      });
    }
  }, [currentFile, isPlaying]);

  const handleSeekMove = (e) => {
    if (!progressContainerRef.current) return;
    const rect = progressContainerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, x / rect.width));
    if (progressFillRef.current) progressFillRef.current.style.width = `${ratio * 100}%`;
    if (progressThumbRef.current) progressThumbRef.current.style.left = `calc(${ratio * 100}% - 8px)`;
  };

  const handleSeekCommit = (e) => {
    if (!progressContainerRef.current) return;
    const rect = progressContainerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, x / rect.width));
    const engine = getAudioEngineInstance();
    const dur = engine.getDuration();
    if (dur > 0) {
      engine.seek(dur * ratio);
    }
  };

  const navItems = [
    { id: 'void', label: 'VOID', icon: Zap },
    { id: 'spectra', label: 'SPECTRA', icon: Sliders },
    { id: 'tuner', label: 'TUNER', icon: BrainCircuit },
    { id: 'alchemy', label: 'ALCHEMY', icon: Wand2 },
    { id: 'archive', label: 'ARCHIVE', icon: Archive },
  ];

  return (
    <div className="h-screen bg-(--color-background) text-foreground overflow-hidden relative antialiased flex flex-col font-body transition-colors duration-1000">

      {/* Constellation Grid Background */}
      <div className="constellation-grid fixed inset-0 z-0 pointer-events-none"
        style={{ '--grid-opacity': '0.05', '--grid-size': '24px' }}
      ></div>

      {/* BACKGROUND VISUALIZER LAYER (active theme) */}
      <div className={`fixed inset-0 z-0 pointer-events-none transition-transform duration-2000 ease-in-out ${isZenMode ? 'scale-[1.3]' : 'scale-100'}`}>
        <React.Suspense fallback={<div className="absolute inset-0 bg-black" />}>
          <CrossDissolve themeId={activeVisualizerId}>
            <ThemeVisualizer isActiveTab={activeTab === 'void'} />
          </CrossDissolve>
        </React.Suspense>
        {/* Theme ambient layer (BioDust for bio, null for thermal) */}
        {ThemeAmbient && <ThemeAmbient />}
        {/* Theme post-FX (vignette + chromatic) */}
        <ThemePostFx />
        {/* Base gradient overlay for depth */}
        <div className="absolute inset-0 bg-linear-to-t from-background/90 via-background/40 to-background/90 mix-blend-multiply"></div>
      </div>


      {/* TOP STATUS NAVIGATION BAR */}
      <AnimatePresence>
        {!isZenMode && (
          <motion.nav 
            initial={{ y: -100 }} animate={{ y: 0 }} exit={{ y: -100 }} transition={{ duration: 0.4, ease: "easeInOut" }}
            className="fixed top-4 left-4 right-4 h-14 z-50 flex justify-between items-center px-6 glass-l2 rounded-full shadow-[0_4px_30px_rgba(0,0,0,0.5)] transition-colors duration-1000"
            style={{ transformOrigin: 'top center', willChange: 'transform' }}
          >
        <div className="flex items-center gap-6">
          <div className="text-[12px] font-black tracking-[0.2em] text-(--color-accent) font-acid uppercase transition-colors duration-1000"
               style={{ color: isHot ? 'var(--theme-hot)' : '' }}>
            GQUALIZE
          </div>
          {/* Metadata Display */}
          <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-black/40 border border-white/5 font-mono text-[10px] text-(--color-dim)">
            <span 
              className="w-1.5 h-1.5 rounded-full animate-pulse transition-colors duration-1000"
              style={{ backgroundColor: isHot ? 'var(--theme-hot)' : 'var(--color-accent)' }}
            ></span>
            <span className="opacity-60">LINK_CORE:</span>
            <span className="text-white font-bold max-w-50 truncate">
              {currentFile ? currentFile.toUpperCase() : 'OFFLINE_NO_STREAM'}
            </span>
            <TempDisplay />
          </div>
        </div>

        <div className="flex items-center gap-3 text-(--color-dim)">
          {/* Play/Pause icon for mobile header */}
          <button
            onClick={togglePlay}
            className="md:hidden p-2 rounded-full hover:bg-white/5 text-(--color-accent) hover:text-white transition-all cursor-pointer"
            title="Play/Pause"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-(--color-accent)" /> : <Play className="w-4 h-4 fill-(--color-accent)" />}
          </button>
          
          <button 
            onClick={() => setCalibrationModalOpen(true)}
            className="p-2 rounded-full hover:bg-white/5 hover:text-white transition-all cursor-pointer"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>
          <button className="p-2 rounded-full hover:bg-white/5 hover:text-white transition-all cursor-pointer">
            <Bell className="w-4 h-4" />
          </button>
          <div className="h-7 w-7 rounded-full border border-white/10 flex items-center justify-center overflow-hidden bg-white/10 text-[10px] font-bold text-(--color-accent) select-none">
            U
          </div>
        </div>

      </motion.nav>
        )}
      </AnimatePresence>

      {/* BODY WRAPPER */}
      <div className="flex flex-1 pt-20 px-4 relative z-20 flex-col md:flex-row overflow-hidden">

        {/* LEFT SIDEBAR NAVIGATION - DESKTOP */}
        <AnimatePresence>
          {!isZenMode && (
            <motion.aside 
              initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ duration: 0.4, ease: "easeInOut" }}
              className="hidden md:flex fixed left-6 top-24 bottom-8 w-50 z-40 flex-col glass-l2 p-5 rounded-[32px] transition-colors duration-1000"
              style={{ transformOrigin: 'left center', willChange: 'transform' }}
            >
          <div className="mb-6">
            <AppLogo />
          </div>

          <nav className="flex-1 space-y-2">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              // Active color shifts slightly towards red based on heat
              const activeColor = isHot ? 'var(--theme-hot)' : 'var(--color-accent)';
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full group flex items-center gap-4 px-4 py-3 rounded-full transition-all duration-300 cursor-pointer ${
                    isActive
                      ? 'bg-white/5 font-bold shadow-inner'
                      : 'text-(--color-dim) hover:bg-white/5 hover:text-white'
                  }`}
                  style={{ 
                    color: isActive ? activeColor : undefined,
                    boxShadow: isActive ? `inset 0 0 15px ${activeColor}40` : undefined
                  }}
                >
                  <item.icon className={`w-4 h-4 transition-colors`} style={{ color: isActive ? activeColor : 'rgba(255,255,255,0.3)' }} />
                  <span className="font-mono text-xs tracking-widest uppercase">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button 
            onClick={() => setActiveTab('archive')}
            className="mt-auto py-3 glass-button rounded-full font-mono text-xs font-bold tracking-widest uppercase flex items-center justify-center gap-2 cursor-pointer transition-colors duration-1000"
            style={{ color: isHot ? 'var(--theme-hot)' : 'var(--color-accent)' }}
          >
            LOAD_TRACK
            <Download className="w-3.5 h-3.5" />
          </button>
        </motion.aside>
          )}
        </AnimatePresence>

        {/* MAIN CANVAS CONTENT AREA - SCROLL CONTAINER */}
        <main 
          style={{ willChange: 'transform' }}
          className={
          isZenMode 
            ? 'fixed inset-0 z-9999 bg-transparent pointer-events-none m-0 p-0 flex items-center justify-center' 
            : 'flex-1 relative z-20 w-full overflow-y-auto scrollbar-thin md:ml-57.5 md:mr-16 px-2 md:px-0 pb-28 md:pb-6 pt-4 md:pt-6 origin-center'
        }>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.02 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className={isZenMode ? 'w-full h-full' : 'w-full flex flex-col items-center justify-center min-h-full'}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* FLOATING RIGHT PLAYER - DESKTOP */}
        <AnimatePresence>
          {!isZenMode && (
            <motion.section 
              initial={{ x: 150 }} animate={{ x: 0 }} exit={{ x: 150 }} transition={{ duration: 0.4, ease: "easeInOut" }}
              className="hidden md:flex md:flex-col fixed right-6 top-1/2 -translate-y-1/2 z-50 items-center py-6 gap-6 glass-l2 rounded-full w-12 transition-colors duration-1000"
              style={{ transformOrigin: 'right center', willChange: 'transform' }}
            >
          <div 
            className="[writing-mode:vertical-lr] rotate-180 font-mono text-[8px] uppercase tracking-[0.2em] opacity-60 select-none transition-colors duration-1000"
            style={{ color: isHot ? 'var(--theme-hot)' : 'var(--color-accent)' }}
          >
            PLAYER
          </div>

          <div className="flex flex-col gap-4 items-center">
            <button
              onClick={togglePlay}
              className="text-(--color-dim) hover:bg-white/10 p-2 rounded-full transition-all active:scale-90 cursor-pointer"
              title="Play/Pause"
            >
              {isPlaying ? (
                <Pause 
                  className="w-4 h-4" 
                  style={{ fill: isHot ? 'var(--theme-hot)' : 'var(--color-accent)', filter: `drop-shadow(0 0 8px ${isHot ? 'var(--theme-hot)' : 'var(--color-accent)'})` }} 
                />
              ) : (
                <Play className="w-4 h-4" />
              )}
            </button>
            <button className="text-(--color-dim) hover:text-white p-2 rounded-full transition-all active:scale-90 cursor-pointer">
              <FfIcon className="w-4 h-4" />
            </button>
            <button className="text-(--color-accent) bg-white/5 p-2 rounded-full transition-all active:scale-90 shadow-inner cursor-pointer">
              <Eye className="w-4 h-4" />
            </button>
            <button className="text-(--color-dim) hover:text-white p-2 rounded-full transition-all active:scale-90 cursor-pointer">
              <ListMusic className="w-4 h-4" />
            </button>
          </div>

          {/* Volume Slider */}
          <div className="mt-2 flex flex-col items-center gap-1">
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const clickY = e.clientY - rect.top;
                const trackHeight = rect.height;
                const newVolume = Math.max(0, Math.min(1, 1 - (clickY / trackHeight)));
                setVolume(newVolume);
                const engine = getAudioEngineInstance();
                engine.setMasterVolume(newVolume);
              }}
              className="w-2 h-20 bg-black/40 relative overflow-hidden rounded-full cursor-pointer hover:bg-white/5 border border-white/10 transition-colors duration-1000"
            >
              <div
                className="absolute bottom-0 left-0 right-0 pointer-events-none transition-all duration-1000"
                style={{ 
                  height: `${volume * 100}%`,
                  backgroundColor: isHot ? 'var(--theme-hot)' : 'var(--color-accent)',
                  boxShadow: `0 0 8px ${isHot ? 'var(--theme-hot)' : 'var(--color-accent)'}`
                }}
              />
            </div>
            <span className="font-mono text-[8px] text-(--color-dim) opacity-40 mt-1 select-none uppercase">Vol</span>
          </div>
        </motion.section>
          )}
        </AnimatePresence>

        {/* BOTTOM FLOATING NAV BAR - MOBILE */}
        <AnimatePresence>
          {!isZenMode && (
            <motion.nav 
              initial={{ y: 150 }} animate={{ y: 0 }} exit={{ y: 150 }} transition={{ duration: 0.4, ease: "easeInOut" }}
              className="md:hidden fixed bottom-4 left-4 right-4 h-16 z-50 flex justify-around items-center glass-l2 rounded-full transition-all duration-1000"
            >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const activeColor = isHot ? 'var(--theme-hot)' : 'var(--color-accent)';
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 px-3 py-1 rounded-full transition-all cursor-pointer ${
                  isActive 
                    ? 'font-bold' 
                    : 'text-(--color-dim) hover:text-white'
                }`}
                style={{
                  color: isActive ? activeColor : undefined,
                  filter: isActive ? `drop-shadow(0 0 6px ${activeColor})` : undefined
                }}
              >
                <item.icon className="w-5 h-5" />
                <span className="text-[8px] font-mono tracking-widest uppercase">{item.label}</span>
              </button>
            );
          })}
        </motion.nav>
          )}
        </AnimatePresence>

        {/* Global Floating AI Core */}
        {activeTab !== 'tuner' && !isZenMode && <GlobalAICore activeTab={activeTab} />}

      </div>
      
      {/* Modals */}
      {/* DeviceCalibrationModal moved to TunerTab or settings */}

      {/* Global Progress Bar (Scrubbable) at the absolute bottom */}
      <div 
        ref={progressContainerRef}
        onPointerDown={(e) => {
          isScrubbingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          handleSeekMove(e);
        }}
        onPointerMove={(e) => {
          if (isScrubbingRef.current) handleSeekMove(e);
        }}
        onPointerUp={(e) => {
          if (isScrubbingRef.current) {
             handleSeekCommit(e);
             isScrubbingRef.current = false;
             e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={(e) => {
          if (isScrubbingRef.current) {
             isScrubbingRef.current = false;
             e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        className="absolute bottom-0 left-0 right-0 h-1 md:h-1.5 cursor-pointer group z-50 overflow-visible"
      >
        <div className="w-full h-full bg-white/10 absolute inset-0"></div>
        <div 
          ref={progressFillRef}
          className="h-full relative transition-colors duration-1000"
          style={{ 
            width: '0%', // Updated via direct DOM
            backgroundColor: isHot ? 'var(--theme-hot)' : 'var(--color-accent)',
            boxShadow: `0 0 10px ${isHot ? 'var(--theme-hot)' : 'var(--color-accent)'}`
          }}
        ></div>
        <div 
          ref={progressThumbRef}
          className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white opacity-0 group-hover:opacity-100 transition-opacity z-10"
          style={{ 
            left: '-8px', // Updated via direct DOM
            boxShadow: `0 0 12px ${isHot ? 'var(--theme-hot)' : 'var(--color-accent)'}`
          }}
        ></div>
      </div>
    </div>
  );
}
