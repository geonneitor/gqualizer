import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAudioStore } from '../../store/useAudioStore';
import { CorePlasma } from '../ui/CorePlasma';

export function GlobalAICore({ activeTab }) {
  const tunerFeedback = useAudioStore(s => s.tunerFeedback);
  const aiNotificationsMuted = useAudioStore(s => s.aiNotificationsMuted);
  const aiColor = useAudioStore(s => s.aiColor);

  const [messages, setMessages] = useState([]);
  const [dragConstraints, setDragConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });

  // Update drag constraints dynamically on window resize
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateConstraints = () => {
      setDragConstraints({
        left: -window.innerWidth + 120,
        right: 16,
        top: -window.innerHeight + 180,
        bottom: 16,
      });
    };
    updateConstraints();
    window.addEventListener('resize', updateConstraints);
    return () => window.removeEventListener('resize', updateConstraints);
  }, []);

  // Telemetry HUD system
  useEffect(() => {
    if (aiNotificationsMuted || !tunerFeedback || tunerFeedback === "Esperando señal de audio...") return;

    const id = Date.now();
    setMessages(prev => [...prev, { id, text: tunerFeedback }]);

    setTimeout(() => {
      setMessages(prev => prev.filter(m => m.id !== id));
    }, 4000);
  }, [tunerFeedback, aiNotificationsMuted]);

  const isTuner = activeTab === 'tuner';

  return (
    <>
      <motion.div
        layout
        layoutId="ai-core-container"
        drag={!isTuner}
        dragMomentum={false}
        dragConstraints={dragConstraints}
        className={`pointer-events-auto flex items-center justify-center relative ${isTuner ? 'w-full h-full' : 'fixed bottom-24 right-8 z-999'}`}
      >
        <CorePlasma isLarge={isTuner} />

        {/* Holographic Telemetry HUD attached to the Orb */}
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-50">
          <AnimatePresence>
            {messages.map((msg, index) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: isTuner ? 20 : 0, scale: 0.8, filter: 'blur(5px)' }}
                animate={{ opacity: 1, y: isTuner ? -120 - (index * 25) : -60 - (index * 25), scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: isTuner ? -180 - (index * 25) : -100 - (index * 25), scale: 1.1, filter: 'blur(10px)' }}
                transition={{ duration: 0.8, ease: "easeOut" }}
                className="absolute font-mono text-[10px] drop-shadow-[0_0_8px_currentColor] tracking-widest uppercase text-center bg-black/60 px-3 py-1 rounded border border-white/20 backdrop-blur-md whitespace-nowrap"
                style={{ color: aiColor }}
              >
                {msg.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

      </motion.div>
    </>
  );
}
