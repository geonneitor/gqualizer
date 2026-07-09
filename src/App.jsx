import React, { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { useAudioStore } from './store/useAudioStore';
import { getAudioEngineInstance } from './audio/AudioEngine';

import AppShell from './components/layout/AppShell';
import VoidTab from './features/void/VoidTab';
import { SpectraTab } from './features/spectra/SpectraTab';
import { TunerTab } from './features/tuner/TunerTab';
import { AlchemyTab } from './features/alchemy/AlchemyTab';
import ArchiveTab from './features/archive/ArchiveTab';
import LoginScreen from './features/auth/LoginScreen';

function App() {
  const [activeTab, setActiveTab] = useState('void');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const activeVisualizer = useAudioStore((s) => s.activeVisualizer);

  useEffect(() => {
    // Warm up the audio engine singleton instance
    const engine = getAudioEngineInstance();
    engine.initialize();
  }, []);

  // Drive the root data-theme attribute from the active visualizer theme.
  // CSS in tokens.css swaps the palette + mode-energy tokens on this attr.
  useEffect(() => {
    document.documentElement.dataset.theme = activeVisualizer;
  }, [activeVisualizer]);

  if (!isAuthenticated) {
    return <LoginScreen onLogin={() => setIsAuthenticated(true)} />;
  }

  return (
    <>
      <AppShell activeTab={activeTab} setActiveTab={setActiveTab}>
        <div className={activeTab === 'void' ? 'block w-full h-full' : 'hidden'}>
          <VoidTab activeTab={activeTab} />
        </div>
        {activeTab === 'spectra' && <SpectraTab />}
        {activeTab === 'tuner' && <TunerTab />}
        {activeTab === 'alchemy' && <AlchemyTab />}
        {activeTab === 'archive' && <ArchiveTab />}
      </AppShell>
      <Analytics />
    </>
  );
}

export default App;
