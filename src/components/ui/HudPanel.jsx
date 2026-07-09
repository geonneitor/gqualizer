/**
 * HudPanel.jsx — Minimal telemetry overlay for the VOID tab.
 *
 * Two corner panels. Left: session state in mono. Right: detected genre and
 * listening session counter. No buttons. The VOID is contemplative; actions
 * live in TUNER and SPECTRA.
 */

import { motion } from 'framer-motion';
import { useAudioStore } from '../../store/useAudioStore';

function fmt(n, digits = 2) {
  return Number(n || 0).toFixed(digits);
}

export default function HudPanel() {
  const temperature = useAudioStore(s => s.globalTemperature);
  const dna = useAudioStore(s => s.masteringDNA);
  const deviceType = useAudioStore(s => s.deviceType);
  const genres = useAudioStore(s => s.userProfile.genresDetected);
  const sessions = useAudioStore(s => s.userProfile.totalSessions);

  // Top-3 genres by count.
  const topGenres = Object.entries(genres || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return (
    <>
      {/* Left panel — session telemetry */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
        className="absolute top-4 left-4 z-30 pointer-events-none font-mono text-[10px] uppercase tracking-[0.18em] text-white/40 leading-relaxed hidden md:block"
      >
        <div className="text-white/70">VOID · STREAM LIVE</div>
        <div className="mt-1">temp&nbsp;&nbsp;{fmt(temperature)}</div>
        <div>sub&nbsp;&nbsp;&nbsp;&nbsp;{fmt(dna.sub)}</div>
        <div>mud&nbsp;&nbsp;&nbsp;&nbsp;{fmt(dna.mud)}</div>
        <div>presence {fmt(dna.presence)}</div>
        <div>air&nbsp;&nbsp;&nbsp;&nbsp;{fmt(dna.air)}</div>
        <div className="mt-1 text-white/30">{deviceType}</div>
      </motion.div>

      {/* Right panel — what we've learned */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.4 }}
        className="absolute top-4 right-4 z-30 pointer-events-none font-mono text-[10px] uppercase tracking-[0.18em] text-white/40 leading-relaxed text-right hidden md:block"
      >
        <div className="text-white/70">SESSIONS · {sessions}</div>
        {topGenres.length === 0 ? (
          <div className="mt-1 text-white/30">no genre memory yet</div>
        ) : (
          <div className="mt-1">
            {topGenres.map(([g, n]) => (
              <div key={g}>
                {g}&nbsp;&nbsp;{n}
              </div>
            ))}
          </div>
        )}
      </motion.div>
    </>
  );
}