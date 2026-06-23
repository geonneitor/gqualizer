import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { useAudioStore } from '../../store/useAudioStore';
import { BrainCircuit, Bell, BellOff } from 'lucide-react';

export function CorePlasma({ isLarge = false }) {
  const isPlaying = useAudioStore(s => s.isPlaying);
  const aiColor = useAudioStore(s => s.aiColor);
  const setAiColor = useAudioStore(s => s.setAiColor);
  const aiNotificationsMuted = useAudioStore(s => s.aiNotificationsMuted);
  const setAiNotificationsMuted = useAudioStore(s => s.setAiNotificationsMuted);
  const setTunerFeedback = useAudioStore(s => s.setTunerFeedback);

  const [isCalibrating, setIsCalibrating] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Física de Resortes (Springs) conectada a Zustand sin causar re-renders de React
  const tempValue = useMotionValue(0);
  const tempSpring = useSpring(tempValue, { stiffness: 200, damping: 15, mass: 0.8 });

  useEffect(() => {
    // Suscripción directa al store: actualiza el MotionValue a 20fps sin re-renderizar CorePlasma
    return useAudioStore.subscribe(
      state => state.globalTemperature,
      (temp) => tempValue.set(temp || 0)
    );
  }, [tempValue]);

  // Transformaciones físicas derivadas de la temperatura musical
  const containerScale = useTransform(tempSpring, [0, 1], [1, 1.1]);
  const baseScale      = useTransform(tempSpring, [0, 1], [1, 1.15]);
  const coreScale      = useTransform(tempSpring, [0, 1], [0.9, 1.25]);

  const handleManualRecalibration = (e) => {
    if (e.target.closest('.ai-menu-btn')) return;
    if (isCalibrating) return;
    setIsCalibrating(true);
    if (!aiNotificationsMuted) {
      setTunerFeedback("[OVERRIDE] Re-alineando espectro...");
    }
    setTimeout(() => setIsCalibrating(false), 2000);
  };

  const currentDuration = isCalibrating ? 0.5 : (isPlaying ? 2 : 8);

  // Animaciones infinitas base (geometría y rotación)
  const plasmaVariants1 = {
    animate: {
      borderRadius: ["15% 85% 15% 85%", "50% 50% 50% 50%", "85% 15% 85% 15%", "15% 85% 15% 85%"],
      rotate: [0, 180, 360],
      transition: { duration: currentDuration, repeat: Infinity, ease: "easeInOut" }
    }
  };

  const plasmaVariants2 = {
    animate: {
      borderRadius: ["50% 50% 50% 50%", "15% 85% 15% 85%", "85% 15% 85% 15%", "50% 50% 50% 50%"],
      rotate: [360, 180, 0],
      transition: { duration: currentDuration * 1.5, repeat: Infinity, ease: "easeInOut" }
    }
  };

  const colors = [
    { name: 'Sky', val: 'var(--color-accent)' },
    { name: 'Violet', val: 'var(--color-tertiary)' },
    { name: 'Heat', val: 'var(--color-error)' }
  ];

  return (
    <div 
      className={`relative group flex items-center justify-center ${isLarge ? 'w-48 h-48 cursor-crosshair' : 'w-20 h-20 cursor-grab active:cursor-grabbing'} rounded-full`}
      onClick={handleManualRecalibration}
      onContextMenu={(e) => { e.preventDefault(); setMenuOpen(!menuOpen); }}
    >
      <AnimatePresence>
        {menuOpen && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className={`absolute z-50 flex gap-2 p-2 glass-l2 rounded-full border border-white/10 shadow-2xl ${isLarge ? '-top-15' : '-top-12.5'}`}
            onClick={(e) => e.stopPropagation()}
          >
            {colors.map(c => (
              <button
                key={c.name}
                onClick={() => setAiColor(c.val)}
                className="ai-menu-btn w-6 h-6 rounded-full border-2 transition-all hover:scale-110"
                style={{ backgroundColor: c.val, borderColor: aiColor === c.val ? 'white' : 'transparent' }}
                title={`Color: ${c.name}`}
              />
            ))}
            <div className="w-px h-6 bg-white/20 mx-1"></div>
            <button 
              onClick={() => setAiNotificationsMuted(!aiNotificationsMuted)}
              className="ai-menu-btn w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/10 text-white"
              title={aiNotificationsMuted ? "Unmute HUD" : "Mute HUD"}
            >
              {aiNotificationsMuted ? <BellOff className="w-3 h-3 text-red-400" /> : <Bell className="w-3 h-3 text-green-400" />}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        animate={{ rotate: isCalibrating ? 360 : (isPlaying ? 90 : 0) }}
        transition={{ duration: isCalibrating ? 1 : 10, repeat: Infinity, ease: "linear" }}
        className="absolute inset-[-20%] rounded-full border border-white/10 opacity-50 group-hover:opacity-100 group-hover:scale-110 transition-all duration-500 pointer-events-none"
        style={{ 
          borderBottomColor: isCalibrating ? 'var(--color-error)' : 'rgba(255,255,255,0.1)',
          borderLeftColor: isCalibrating ? 'var(--color-error)' : 'rgba(255,255,255,0.1)',
          borderRightColor: isCalibrating ? 'var(--color-error)' : 'rgba(255,255,255,0.1)',
          borderTopColor: aiColor 
        }}
      />
      
      <motion.div 
        className="absolute inset-0 flex items-center justify-center mix-blend-screen opacity-[0.92] pointer-events-none overflow-visible"
        style={{ scale: containerScale }}
      >
        <motion.div 
          variants={plasmaVariants1}
          animate="animate"
          className="absolute w-[121%] h-[121%] opacity-50 blur-sm"
          style={{ backgroundColor: aiColor, boxShadow: `0 0 30px ${aiColor}`, scale: baseScale }}
        />
        <motion.div 
          variants={plasmaVariants2}
          animate="animate"
          className="absolute w-[99%] h-[99%] opacity-60 blur-[10px] mix-blend-color-dodge"
          style={{ backgroundColor: aiColor === 'var(--color-tertiary)' ? 'var(--color-accent)' : 'var(--color-tertiary)', scale: coreScale }}
        />
        <motion.div 
          variants={plasmaVariants1}
          animate="animate"
          className="absolute w-[66%] h-[66%] bg-white opacity-90 blur-xs"
          style={{ animationDirection: 'reverse', scale: coreScale }}
        />
      </motion.div>

      <motion.div style={{ scale: containerScale }}>
        <BrainCircuit className={`${isLarge ? 'w-10 h-10' : 'w-6 h-6'} text-black relative z-20 drop-shadow-[0_0_10px_white] transition-transform duration-500 ${isCalibrating ? 'scale-125' : 'group-hover:scale-110'} pointer-events-none`} />
      </motion.div>
    </div>
  );
}
