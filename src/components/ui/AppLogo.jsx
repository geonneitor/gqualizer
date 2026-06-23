import React from 'react';

export default function AppLogo() {
  return (
    <div className="mb-8 select-none">
      <div className="flex items-center gap-2 mb-2 justify-center md:justify-start">
        <div className="w-3 h-3 rounded-full bg-(--color-accent) shadow-[0_0_8px_var(--color-accent-glow)]"></div>
        <h1 className="font-display text-xl text-white font-black tracking-tighter drop-shadow-[0_0_8px_var(--color-accent-glow)]">
          GQUALIZE
        </h1>
      </div>
      <p className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-widest pl-5 hidden md:block">
        V3.0.4_STABLE
      </p>
    </div>
  );
}
