import { useEffect, useState } from 'react';
import { getAudioEngineInstance } from './AudioEngine';

export function useAudioEngine() {
  const [isReady, setIsReady] = useState(false);
  const engine = getAudioEngineInstance();

  useEffect(() => {
    // Ensure initialized
    engine.initialize();
    setIsReady(true);
  }, []);

  return { engine, isReady };
}
