/**
 * useExpansionEvent.js — Detects "memorable moments" in the audio stream.
 *
 * Triggers a single event when any of these conditions is sustained for 1.2s:
 *   - Sub-bass average energy > 0.7 (the floor dropping out)
 *   - Treble average energy > 0.6 (cymbals / hats opening up)
 *   - globalTemperature crosses 0.7 (session heat climax)
 *
 * After firing, the hook enters a cooldown of 8 seconds. The next event
 * requires all conditions to fall below thresholds again before re-arming.
 *
 * This is intentionally conservative: better to miss a moment than to fire
 * on every snare hit.
 */

import { useEffect, useRef } from 'react';
import { getAudioEngineInstance } from '../../../audio/AudioEngine';
import { useAudioStore } from '../../../store/useAudioStore';
import { publishExpansion } from './expansionBus';

const SUB_BIN_COUNT   = 4;     // bins 0-3 = ~0–350Hz
const TREBLE_BIN_START = 32;   // bins 32+ = ~2.7kHz up
const TREBLE_BIN_COUNT = 96;

const SUB_THRESHOLD   = 0.7;
const TREBLE_THRESHOLD = 0.6;
const TEMP_THRESHOLD  = 0.7;
const SUSTAIN_MS      = 1200;
const COOLDOWN_MS     = 8000;

export function useExpansionEvent(onEvent) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  // Refs that survive across RAFs without triggering re-renders.
  const state = useRef({
    candidateStart: null,   // ms when a candidate condition first became true
    candidateType: null,    // 'sub' | 'treble' | 'temperature' — which threshold is exceeded
    cooldownUntil: 0,       // ms timestamp; events are suppressed until then
    armed: true,            // must fall back below threshold before next candidate
  });

  useEffect(() => {
    const engine = getAudioEngineInstance();
    let rafId = 0;

    const tick = () => {
      const { freq } = engine.getAnalyserData();
      const now = performance.now();
      const s = state.current;

      if (now < s.cooldownUntil) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Sample current intensities.
      let sub = 0;
      if (freq?.length) {
        for (let i = 0; i < SUB_BIN_COUNT; i++) sub += freq[i] || 0;
        sub /= SUB_BIN_COUNT * 255;
      }
      let treble = 0;
      if (freq?.length) {
        for (let i = TREBLE_BIN_START; i < TREBLE_BIN_START + TREBLE_BIN_COUNT; i++) treble += freq[i] || 0;
        treble /= TREBLE_BIN_COUNT * 255;
      }
      const temperature = useAudioStore.getState().globalTemperature;

      // Determine which (if any) threshold is currently exceeded.
      let currentType = null;
      if (sub >= SUB_THRESHOLD)      currentType = 'sub';
      else if (treble >= TREBLE_THRESHOLD) currentType = 'treble';
      else if (temperature >= TEMP_THRESHOLD) currentType = 'temperature';

      // Disarm whenever no threshold is exceeded — required so brief peaks
      // don't chain into a fire the instant cooldown ends.
      if (currentType === null) {
        s.armed = true;
        s.candidateStart = null;
        s.candidateType = null;
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Re-arm only after the candidate changes or falls; otherwise, a
      // sustained peak shouldn't fire twice.
      if (!s.armed) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      // First sample of this candidate — start the clock.
      if (s.candidateType !== currentType) {
        s.candidateType = currentType;
        s.candidateStart = now;
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Same candidate sustained — has it lasted long enough?
      if (now - s.candidateStart >= SUSTAIN_MS) {
        s.armed = false;
        s.cooldownUntil = now + COOLDOWN_MS;
        s.candidateStart = null;
        s.candidateType = null;
        if (onEventRef.current) {
          onEventRef.current({ type: currentType, timestamp: now });
        }
        // Publish to module-level bus so visual layers (SkyLayers, ExpansionWave)
        // can react on the next frame without a Zustand re-render.
        publishExpansion({ type: currentType }, now / 1000);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);
}
