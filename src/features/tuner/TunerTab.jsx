import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioStore } from '../../store/useAudioStore';
import { CorePlasma } from '../../components/ui/CorePlasma';
import { Wand2, Headphones, Sparkles, Brain, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getMasteringAgentInstance } from '../../audio/MasteringAgent';
import { getAudioEngineInstance } from '../../audio/AudioEngine';
import { generateAmbientObservation } from '../../audio/aiTuner';

const DEVICE_PROFILES = [
  { id: 'inear',    label: 'In-Ear Monitors',     sub: 'Compacto, +presencia' },
  { id: 'overear',  label: 'Over-Ear Studio',     sub: 'Plano, balanceado' },
  { id: 'monitor',  label: 'Studio Monitor (Flat)', sub: 'Referencia, sin curva' },
  { id: 'speakers', label: 'Desktop Speakers',    sub: 'Sala, +bajos/aires' },
];

function Toggle({ checked, onChange, label }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`flex items-center gap-3 w-full p-3 rounded-lg border transition-all cursor-pointer ${
        checked
          ? 'border-(--color-tertiary) bg-(--color-tertiary)/10'
          : 'border-white/10 bg-white/5 hover:bg-white/10'
      }`}
    >
      <div className={`relative w-10 h-5 rounded-full transition-colors ${checked ? 'bg-(--color-tertiary)' : 'bg-white/10'}`}>
        <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </div>
      <span className="font-mono text-[10px] uppercase tracking-widest text-white text-left flex-1">
        {label}
      </span>
    </button>
  );
}

function Stat({ label, value, accent = 'text-(--color-accent)' }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[8px] text-(--color-dim) uppercase tracking-widest">{label}</span>
      <span className={`font-mono text-base font-bold ${accent}`}>{value}</span>
    </div>
  );
}

export function TunerTab() {
  // Store
  const isPlaying       = useAudioStore(s => s.isPlaying);
  const currentFile     = useAudioStore(s => s.currentFile);
  const deviceType      = useAudioStore(s => s.deviceType);
  const setDeviceType   = useAudioStore(s => s.setDeviceType);
  const tunerState      = useAudioStore(s => s.tunerState);
  const tunerFeedback   = useAudioStore(s => s.tunerFeedback);
  const lastRecommendation = useAudioStore(s => s.lastRecommendation);
  const masteringDNA    = useAudioStore(s => s.masteringDNA) || { sub: 0, mud: 0, presence: 0, air: 0 };
  const tunerLearnFromUser = useAudioStore(s => s.tunerLearnFromUser);
  const setTunerLearnFromUser = useAudioStore(s => s.setTunerLearnFromUser);
  const shareAnonymously = useAudioStore(s => s.shareAnonymously);
  const setShareAnonymously = useAudioStore(s => s.setShareAnonymously);
  const userProfile     = useAudioStore(s => s.userProfile) || {
    bassAdjustment: 0, presenceAdjustment: 0, preferredDevice: null,
    totalSessions: 0, totalListeningMs: 0, genresDetected: {},
  };
  const updateUserProfile = useAudioStore(s => s.updateUserProfile);
  const incrementGenreCount = useAudioStore(s => s.incrementGenreCount);
  const setTunerState   = useAudioStore(s => s.setTunerState);
  const setTunerFeedback = useAudioStore(s => s.setTunerFeedback);
  const setLastRecommendation = useAudioStore(s => s.setLastRecommendation);

  const [pulseOrb, setPulseOrb] = useState(false);

  const agent = getMasteringAgentInstance();

  // ── AI Message Log ────────────────────────────────────────────────────
  const [aiLog, setAiLog] = useState([]);
  const [, tickTime]      = useState(0); // fuerza re-render para timestamps relativos
  const msgIdRef          = useRef(0);
  const lastAmbientRef    = useRef(0);
  const dnaRef            = useRef(masteringDNA);

  // Mantiene dnaRef actualizado sin que sea dep de los effects de intervalo
  useEffect(() => { dnaRef.current = masteringDNA; }, [masteringDNA]);

  /** Añade una entrada al log (máx 4). type: 'analysis' | 'ambient' | 'system' */
  const addToLog = useCallback((text, type = 'system') => {
    setAiLog(prev => [{
      id:   ++msgIdRef.current,
      text,
      type,
      time: Date.now(),
    }, ...prev].slice(0, 4));
  }, []);

  /** Label de tiempo relativo */
  const getTimeLabel = (time) => {
    const s = Math.floor((Date.now() - time) / 1000);
    if (s < 10)   return 'ahora';
    if (s < 60)   return `hace ${s}s`;
    if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
    return 'antes';
  };

  // Re-renders labels cada 15s
  useEffect(() => {
    const id = setInterval(() => tickTime(n => n + 1), 15000);
    return () => clearInterval(id);
  }, []);

  // Observador ambiental: revisa DNA cada 8s, dispara máx 1 mensaje cada 30s
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => {
      const now = Date.now();
      if (now - lastAmbientRef.current < 30000) return;
      const obs = generateAmbientObservation(dnaRef.current);
      if (obs) {
        addToLog(obs, 'ambient');
        lastAmbientRef.current = now;
      }
    }, 8000);
    return () => clearInterval(id);
  }, [isPlaying, addToLog]);

  // Increment session counter when a new track loads (only if Learn is on)
  useEffect(() => {
    if (!currentFile) return;
    if (!tunerLearnFromUser) return;
    const lastTracked = useAudioStore.getState().userProfile?.lastTrackedFile;
    if (lastTracked === currentFile) return;
    updateUserProfile({
      totalSessions: (userProfile.totalSessions || 0) + 1,
      preferredDevice: deviceType,
      lastTrackedFile: currentFile,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFile, tunerLearnFromUser]);

  const [savedProfiles, setSavedProfiles] = useState([]);
  useEffect(() => {
    import('../../audio/vaultStorage').then(({ listMasteringProfiles }) => {
      listMasteringProfiles().then(setSavedProfiles).catch(console.error);
    });
  }, [userProfile.totalSessions]); // Reload when session count changes

  const handleOptimize = async () => {
    if (!isPlaying || tunerState === 'analyzing') return;
    setTunerState('analyzing');
    setTunerFeedback('🎧 Capturando espectro... 0%');
    try {
      const rec = await agent.generateSnapshot(useAudioStore);
      if (!rec) {
        setTunerFeedback('⚠ No pude capturar el espectro. Intenta de nuevo.');
        setTunerState('idle');
        return;
      }
      setTunerState('applying');
      const state = useAudioStore.getState();
      const engine = getAudioEngineInstance();

      // Apply EQ corrections
      if (Array.isArray(rec.eqCorrections)) {
        const newGains = state.eqGains.map((g, i) =>
          Math.min(12, Math.max(-12, g + (rec.eqCorrections[i] || 0)))
        );
        state.setEQGains(newGains);
        newGains.forEach((g, i) => engine.setEQGain(i, g));
      }

      // Apply mastering corrections (merge into existing)
      if (rec.masteringCorrections) {
        const merged = { ...state.mastering, ...rec.masteringCorrections };
        state.setMastering(merged);
        engine.applyMastering(merged);
      }

      setLastRecommendation(rec);
      setTunerFeedback(`✅ Score ${rec.quality}/100`);
      if (rec.summary) addToLog(rec.summary, 'analysis');
      setTunerState('idle');
    } catch (err) {
      const errMsg = err?.message || 'Error desconocido';
      setTunerFeedback(`⚠ ${errMsg}`);
      addToLog(`No pude completar el análisis. ${errMsg}`, 'system');
      setTunerState('error');
    }
  };

  const handleOrbTap = () => {
    setPulseOrb(true);
    setTimeout(() => setPulseOrb(false), 1500);
    if (!isPlaying) {
      addToLog('Carga un track desde ARCHIVE y dale Play para comenzar.', 'system');
      return;
    }
    // Observación inmediata (ignora rate limit — acción explícita del usuario)
    const obs = generateAmbientObservation(dnaRef.current);
    if (obs) {
      addToLog(obs, 'ambient');
      lastAmbientRef.current = Date.now();
    } else {
      addToLog('La mezcla suena equilibrada. Pulsa OPTIMIZE si quieres ajustes finos.', 'system');
    }
  };

  const topGenres = Object.entries(userProfile.genresDetected || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const dnaColor = (val) => {
    if (val < 0.15) return 'bg-white/10';
    if (val < 0.4)  return 'bg-(--color-accent)';
    if (val < 0.7)  return 'bg-(--color-tertiary)';
    return 'bg-(--color-error)';
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 animate-in fade-in duration-300 pt-4 pb-12">

      {/* Header */}
      <header className="flex justify-between items-end border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <Wand2 className="w-6 h-6 text-(--color-accent) drop-shadow-[0_0_8px_var(--color-accent-glow)]" />
          <div>
            <h1 className="font-display text-2xl text-white font-black uppercase tracking-tighter drop-shadow-[0_0_8px_var(--color-accent-glow)]">
              AI TUNER
            </h1>
            <p className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-widest mt-1">
              {currentFile ? `Optimizando: ${currentFile}` : 'Carga un track desde ARCHIVE'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full animate-pulse ${isPlaying ? 'bg-green-400' : 'bg-white/30'}`} />
          <span className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest">
            {isPlaying ? 'STREAM_LIVE' : 'STREAM_IDLE'}
          </span>
        </div>
      </header>

      {/* Top grid: orb + optimize / device + learn */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* LEFT — Orb + Optimize */}
        <section className="glass-l2 rounded-(--radius-xl) p-6 md:p-8 flex flex-col items-center justify-between gap-6 shadow-[0_20px_50px_rgba(0,0,0,0.5)] min-h-105 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-linear-to-r from-transparent via-(--color-accent) to-transparent opacity-50" />

          <div className="flex flex-col items-center gap-2 z-10">
            <span className="font-mono text-[9px] text-(--color-dim) uppercase tracking-widest">
              CORE ENTITY
            </span>
          </div>

          <motion.div
            animate={{ scale: pulseOrb ? [1, 1.1, 1] : 1 }}
            transition={{ duration: 0.6 }}
            onClick={handleOrbTap}
            className="cursor-pointer z-10"
          >
            <CorePlasma isLarge />
          </motion.div>

          <button
            onClick={handleOptimize}
            disabled={!isPlaying || tunerState === 'analyzing'}
            className={`relative z-10 w-full max-w-xs py-5 px-6 rounded-(--radius-lg) font-display text-base md:text-lg font-black uppercase tracking-widest transition-all duration-300 cursor-pointer border-2 ${
              !isPlaying
                ? 'bg-white/5 border-white/10 text-(--color-dim) opacity-40 cursor-not-allowed'
                : tunerState === 'analyzing'
                  ? 'bg-(--color-tertiary)/20 border-(--color-tertiary) text-(--color-tertiary) animate-pulse shadow-[0_0_30px_rgba(192,129,255,0.4)] cursor-wait'
                  : 'bg-linear-to-r from-(--color-accent)/20 to-(--color-tertiary)/20 border-(--color-accent) text-white hover:scale-[1.02] hover:shadow-[0_0_40px_rgba(123,209,250,0.5)] active:scale-95 shadow-[0_0_20px_rgba(123,209,250,0.2)]'
            }`}
          >
            <span className="flex items-center justify-center gap-3">
              <Sparkles className="w-5 h-5" />
              {tunerState === 'analyzing' ? 'OPTIMIZANDO...' : 'OPTIMIZE'}
              <ChevronRight className="w-5 h-5" />
            </span>
          </button>

          <span className="font-mono text-[9px] text-(--color-dim)/60 uppercase tracking-widest z-10">
            3 seg · análisis local · sin red
          </span>
        </section>

        {/* RIGHT — Device + Learn + Profile */}
        <section className="flex flex-col gap-6">

          {/* Device Target */}
          <div className="glass-l2 rounded-(--radius-xl) p-5 shadow-2xl">
            <h2 className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest mb-3 flex items-center gap-2">
              <Headphones className="w-4 h-4 text-(--color-accent)" />
              Tu dispositivo
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {DEVICE_PROFILES.map(p => {
                const active = deviceType === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setDeviceType(p.id)}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-(--color-tertiary) bg-(--color-tertiary)/10 shadow-[0_0_15px_rgba(192,129,255,0.2)]'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <div className={`font-mono text-[10px] font-bold uppercase tracking-wider ${active ? 'text-(--color-tertiary)' : 'text-white'}`}>
                      {p.label}
                    </div>
                    <div className="font-body text-[9px] text-(--color-dim) mt-1 leading-tight">
                      {p.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Learn From Me */}
          <div className="glass-l2 rounded-(--radius-xl) p-5 shadow-2xl">
            <h2 className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest mb-3 flex items-center gap-2">
              <Brain className="w-4 h-4 text-(--color-accent)" />
              Memoria local
            </h2>
            <Toggle
              checked={tunerLearnFromUser}
              onChange={setTunerLearnFromUser}
              label="Aprender de mi gusto"
            />
            <p className="font-body text-[10px] text-(--color-dim)/70 mt-2 leading-relaxed">
              Recordaré qué dispositivo usas y qué géneros escuchas.
              <span className="text-(--color-accent)"> Todo queda en tu equipo.</span>
            </p>
            {tunerLearnFromUser && (
              <div className="mt-3 pt-3 border-t border-white/5">
                <Toggle
                  checked={shareAnonymously}
                  onChange={setShareAnonymously}
                  label="Compartir perfil (opt-in)"
                />
                <p className="font-body text-[9px] text-(--color-dim)/50 mt-2 leading-relaxed">
                  Si activas esto, GQUALIZE puede enviar tu perfil EQ (sin audio, sin nombres) para mejorar la biblioteca comunitaria.
                </p>
              </div>
            )}
          </div>

          {/* What I Know About You */}
          <div className="glass-l2 rounded-(--radius-xl) p-5 shadow-2xl">
            <h2 className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest mb-4 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-(--color-accent)" />
              Lo que sé de ti
            </h2>

            {userProfile.totalSessions === 0 ? (
              <p className="font-body text-xs text-(--color-dim)/70 italic leading-relaxed">
                Aún no sé mucho. Activa "Aprender de mi gusto", carga un par de canciones y pulsa OPTIMIZE.
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-3">
                  <Stat label="Sesiones" value={userProfile.totalSessions} />
                  <Stat
                    label="Dispositivo"
                    value={userProfile.preferredDevice ? userProfile.preferredDevice.toUpperCase() : '—'}
                    accent="text-(--color-tertiary)"
                  />
                  <Stat
                    label="Géneros"
                    value={topGenres.length}
                    accent="text-(--color-error)"
                  />
                </div>

                {topGenres.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="font-mono text-[8px] text-(--color-dim)/70 uppercase tracking-widest">
                      Lo que más escuchas
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {topGenres.map(([genre, count]) => (
                        <span
                          key={genre}
                          className="px-2.5 py-1 rounded-full bg-(--color-accent)/10 border border-(--color-accent)/30 font-mono text-[9px] text-(--color-accent) uppercase tracking-wider"
                        >
                          {genre} · {count}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {savedProfiles.length > 0 && (
                  <div className="flex flex-col gap-2 mt-2 pt-4 border-t border-white/5">
                    <span className="font-mono text-[8px] text-(--color-dim)/70 uppercase tracking-widest">
                      Perfiles Aprendidos (Memoria Local)
                    </span>
                    <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto scrollbar-thin pb-2 pr-2">
                      {savedProfiles.map(p => (
                        <div 
                          key={p.fingerprint} 
                          className="px-2.5 py-1.5 rounded-md bg-white/5 border border-white/10 font-mono text-[9px] text-(--color-dim) truncate max-w-[180px] hover:text-white transition-colors cursor-default"
                          title={`Score: ${p.quality}/100 • ${p.genre}`}
                        >
                          {p.fingerprint.split('_')[0] || p.fingerprint}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Mastering DNA bars */}
      <section className="glass-l2 rounded-(--radius-xl) p-6 shadow-2xl">
        <div className="flex justify-between items-center mb-5">
          <h2 className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest">
            Mastering DNA · espectro en vivo
          </h2>
          <span className="font-mono text-[9px] text-(--color-dim)/50 uppercase tracking-widest">
            4 bandas · energía 0–1
          </span>
        </div>
        <div className="grid grid-cols-4 gap-4">
          {['sub', 'mud', 'presence', 'air'].map(band => {
            const v = masteringDNA[band] || 0;
            return (
              <div key={band} className="flex flex-col gap-2">
                <div className="relative h-32 bg-black/60 rounded-lg border border-white/10 overflow-hidden">
                  <div
                    className={`absolute bottom-0 w-full transition-all duration-500 ease-out ${dnaColor(v)}`}
                    style={{ height: `${Math.round(v * 100)}%` }}
                  >
                    <div className="absolute top-0 w-full h-0.5 bg-white/60" />
                  </div>
                  <div className="absolute inset-0 flex items-end justify-center pb-1">
                    <span className="font-mono text-[10px] font-bold text-white drop-shadow-[0_0_4px_black]">
                      {Math.round(v * 100)}%
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[9px] text-(--color-dim) uppercase tracking-widest text-center">
                  {band}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI Conversation Log */}
      <section className="glass-l2 rounded-(--radius-xl) p-5 shadow-2xl flex flex-col gap-4">

        {/* Cabecera */}
        <div className="flex justify-between items-center">
          <h2 className="font-mono text-[10px] text-(--color-dim) uppercase tracking-widest flex items-center gap-2">
            <motion.span
              animate={{ opacity: isPlaying ? [0.25, 1, 0.25] : 0.2 }}
              transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
              className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-green-400' : 'bg-white/20'}`}
            />
            Sonic AI
          </h2>
          <span className="font-mono text-[8px] text-(--color-dim)/40 uppercase tracking-widest">
            {tunerState === 'analyzing' ? 'analizando…'
              : isPlaying ? 'escuchando'
              : 'en espera'}
          </span>
        </div>

        {/* Barra de progreso — solo durante análisis */}
        <AnimatePresence>
          {tunerState === 'analyzing' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="h-px bg-white/10 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-(--color-accent) rounded-full"
                  animate={{ width: `${Math.min(100, parseInt(tunerFeedback?.match(/(\d+)%/)?.[1] || '0', 10))}%` }}
                  transition={{ duration: 0.2 }}
                />
              </div>
              <p className="font-mono text-[9px] text-(--color-dim)/50 mt-1.5">
                {tunerFeedback?.replace(/[\u2705\u26A0\uD83C-\uDFFF\u2600-\u27BF]\s*/g, '')}
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Log de mensajes */}
        <div className="flex flex-col gap-3 min-h-18">
          <AnimatePresence initial={false}>
            {aiLog.length === 0 ? (
              <motion.p
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="font-body text-xs text-(--color-dim)/40 italic leading-relaxed"
              >
                {isPlaying
                  ? 'Escuchando tu mezcla… toca el orbe para un comentario rápido.'
                  : 'Carga un track y pulsa OPTIMIZE para empezar.'}
              </motion.p>
            ) : (
              aiLog.map((msg, i) => (
                <motion.div
                  key={msg.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: Math.max(0.18, 1 - i * 0.24), y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="flex items-start gap-2.5"
                >
                  <span className={`mt-1.25 w-1.5 h-1.5 rounded-full shrink-0 ${
                    msg.type === 'analysis' ? 'bg-(--color-accent)' :
                    msg.type === 'ambient'  ? 'bg-(--color-tertiary)/80' :
                    'bg-white/25'
                  }`} />
                  <div className="flex-1 min-w-0">
                    <p className="font-body text-[11px] text-white/80 leading-relaxed">{msg.text}</p>
                    <span className="font-mono text-[8px] text-(--color-dim)/35 mt-0.5 block">
                      {getTimeLabel(msg.time)}
                    </span>
                  </div>
                </motion.div>
              ))
            )}
          </AnimatePresence>
        </div>

        {/* Stats rápidas tras el primer análisis */}
        {lastRecommendation && tunerState !== 'analyzing' && (
          <div className="flex gap-5 pt-3 border-t border-white/5">
            <div className="flex flex-col">
              <span className="font-mono text-[7px] text-(--color-dim)/40 uppercase tracking-widest">Score</span>
              <span className="font-mono text-sm font-bold text-(--color-accent)">{lastRecommendation.quality}/100</span>
            </div>
            <div className="flex flex-col">
              <span className="font-mono text-[7px] text-(--color-dim)/40 uppercase tracking-widest">Confianza</span>
              <span className="font-mono text-sm font-bold text-(--color-tertiary)">{Math.round((lastRecommendation.confidence || 0) * 100)}%</span>
            </div>
            {lastRecommendation.genre && (
              <div className="flex flex-col">
                <span className="font-mono text-[7px] text-(--color-dim)/40 uppercase tracking-widest">Género</span>
                <span className="font-mono text-sm font-bold text-white/50 capitalize">{lastRecommendation.genre}</span>
              </div>
            )}
          </div>
        )}

      </section>
    </div>
  );
}