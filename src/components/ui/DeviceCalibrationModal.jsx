import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Headphones, Speaker, MonitorSpeaker, Ear, X, ShieldCheck } from 'lucide-react';
import { useAudioStore } from '../../store/useAudioStore';

const DEVICES = [
  { id: 'inear_bt', label: 'Bluetooth In-Ear / Earbuds', icon: Ear, desc: 'Optimizado para evitar fase robótica y sibilancia. (Ej: Skullcandy, AirPods)' },
  { id: 'overear', label: 'Over-Ear Premium', icon: Headphones, desc: 'Perfil neutro. Alta capacidad de bajos sin saturar.' },
  { id: 'studio', label: 'Studio Monitors', icon: MonitorSpeaker, desc: 'Expansión estéreo al máximo. Cero coloreo de frecuencia.' },
  { id: 'speaker', label: 'Altavoz Pequeño / Teléfono', icon: Speaker, desc: 'Limitador agresivo para evitar clipping. Cálido y sin distorsión.' }
];

export default function DeviceCalibrationModal() {
  const isOpen = useAudioStore(s => s.isCalibrationModalOpen);
  const setOpen = useAudioStore(s => s.setCalibrationModalOpen);
  const deviceType = useAudioStore(s => s.deviceType);
  const setDeviceType = useAudioStore(s => s.setDeviceType);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-9999 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="absolute inset-0 bg-black/80 backdrop-blur-md cursor-pointer"
        />

        {/* Modal Content */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative w-full max-w-lg glass-l2 bg-background/90 rounded-[32px] p-6 md:p-8 shadow-2xl border border-white/10"
        >
          <button 
            onClick={() => setOpen(false)}
            className="absolute top-6 right-6 text-white/50 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="flex items-center gap-3 mb-2">
            <ShieldCheck className="w-6 h-6 text-(--color-accent)" />
            <h2 className="text-xl font-acid text-white tracking-wider">CALIBRACIÓN DE HARDWARE</h2>
          </div>
          <p className="text-sm text-white/50 font-body mb-8">
            Selecciona tu dispositivo de escucha. La IA ajustará los algoritmos de 
            ancho estéreo y excitación de fase para evitar el efecto "autotune/robot" 
            en dispositivos con DSP interno como Bluetooth.
          </p>

          <div className="grid gap-3">
            {DEVICES.map(dev => {
              const isActive = deviceType === dev.id;
              return (
                <button
                  key={dev.id}
                  onClick={() => setDeviceType(dev.id)}
                  className={`flex items-start gap-4 p-4 rounded-3xl transition-all cursor-pointer border text-left ${
                    isActive 
                      ? 'bg-white/10 border-(--color-accent) shadow-[inset_0_0_20px_rgba(255,255,255,0.05)]' 
                      : 'bg-black/20 border-white/5 hover:bg-white/5'
                  }`}
                >
                  <div className={`p-3 rounded-full ${isActive ? 'bg-(--color-accent) text-black' : 'bg-white/5 text-white/50'}`}>
                    <dev.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className={`font-bold text-sm tracking-wide mb-1 ${isActive ? 'text-(--color-accent)' : 'text-white/90'}`}>
                      {dev.label}
                    </h3>
                    <p className="text-xs text-white/40 leading-relaxed font-mono">
                      {dev.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex justify-end">
            <button 
              onClick={() => setOpen(false)}
              className="px-8 py-3 rounded-full bg-(--color-accent) text-black font-bold tracking-widest uppercase text-xs hover:scale-105 active:scale-95 transition-transform"
            >
              Aplicar Perfil
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
