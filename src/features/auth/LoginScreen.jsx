import React, { useEffect, useRef } from 'react';
import { Fingerprint, Key, ArrowRight } from 'lucide-react';

const WebGLSpaceBackground = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl');
    if (!gl) return;

    const vsSource = `
      attribute vec4 aVertexPosition;
      varying vec2 v_texCoord;
      void main() {
        gl_Position = aVertexPosition;
        v_texCoord = aVertexPosition.xy * 0.5 + 0.5;
      }
    `;

    const fsSource = `
      precision highp float;
      varying vec2 v_texCoord;
      uniform float u_time;
      uniform vec2 u_resolution;
      void main() {
        vec2 uv = v_texCoord;
        float shimmer = sin(uv.x * 10.0 + u_time) * cos(uv.y * 8.0 - u_time * 0.5);
        shimmer += sin(uv.y * 15.0 + u_time * 0.8) * cos(uv.x * 12.0 - u_time * 0.3);
        float r = shimmer * 0.05;
        float g = shimmer * 0.03;
        float b = shimmer * 0.08;
        vec3 baseColor = vec3(0.015, 0.05, 0.13); // Deep midnight space
        vec3 glowColor = vec3(0.48, 0.82, 0.98) * shimmer; // Sky Blue
        vec3 finalColor = baseColor + glowColor * 0.25;
        float pulse = sin(u_time * 0.5) * 0.5 + 0.5;
        finalColor += vec3(0.75, 0.51, 1.0) * shimmer * pulse * 0.05;
        finalColor += vec3(0.48, 0.82, 0.98) * shimmer * (1.0 - pulse) * 0.05;
        gl_FragColor = vec4(finalColor, 0.12 + shimmer * 0.04);
      }
    `;

    const compileShader = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };

    const program = gl.createProgram();
    gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(program);
    gl.useProgram(program);

    const positions = new Float32Array([-1, 1, 1, 1, -1, -1, 1, -1]);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const posAttrib = gl.getAttribLocation(program, "aVertexPosition");
    gl.enableVertexAttribArray(posAttrib);
    gl.vertexAttribPointer(posAttrib, 2, gl.FLOAT, false, 0, 0);

    const timeLoc = gl.getUniformLocation(program, "u_time");
    const resLoc = gl.getUniformLocation(program, "u_resolution");

    let animationFrameId;
    let startTime = Date.now();
    const render = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform1f(timeLoc, (Date.now() - startTime) / 1000.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      animationFrameId = requestAnimationFrame(render);
    };
    animationFrameId = requestAnimationFrame(render);
    
    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 z-0 pointer-events-none opacity-85 w-full h-full" />;
};

export default function LoginScreen({ onLogin }) {
  return (
    <div className="min-h-screen bg-[#040e21] text-foreground font-body relative overflow-hidden flex items-center justify-start antialiased">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;700;900&family=Syne:wght@700;800&display=swap');

        /* panel-organic-fx + panel-deep-glow keyframes now live in global.css */

        @keyframes deepGlowBg {
          0%, 100% { filter: drop-shadow(0 0 15px rgba(123,209,250,0.15)) brightness(1); }
          50% { filter: drop-shadow(0 0 35px rgba(192,129,255,0.35)) brightness(1.15); }
        }
        @keyframes glitch-scan {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(200%); }
        }
        @keyframes slideInLeft {
          0% { transform: translateX(-100%); opacity: 0; }
          100% { transform: translateX(0); opacity: 1; }
        }
        @keyframes fadeInUp {
          0% { transform: translateY(20px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes shimmer {
          0% { background-color: rgba(255, 255, 255, 0.002); backdrop-filter: blur(2px) hue-rotate(0deg); }
          100% { background-color: rgba(255, 255, 255, 0.008); backdrop-filter: blur(4px) hue-rotate(30deg); }
        }
        /* .panel-organic-fx now lives in global.css */
        .bg-organic-fx {
          animation: panel-organic-fx 7s infinite, deepGlowBg 5s ease-in-out infinite alternate;
        }
        .slide-in-left { animation: slideInLeft 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .fade-in-up { opacity: 0; animation: fadeInUp 0.6s ease-out forwards; }
        .delay-100 { animation-delay: 0.1s; }
        .delay-200 { animation-delay: 0.2s; }
        .delay-300 { animation-delay: 0.3s; }
        .delay-400 { animation-delay: 0.4s; }
        .animate-shimmer { animation: shimmer 8s infinite alternate; }
        .btn-glitch { position: relative; overflow: hidden; }
        .btn-glitch::after {
          content: '';
          position: absolute;
          top: 0; left: 0; width: 100%; height: 10px;
          background: rgba(255, 255, 255, 0.2);
          filter: blur(2px);
          opacity: 0;
          transform: translateY(-100%);
          transition: opacity 0.3s;
        }
        .btn-glitch:hover::after {
          opacity: 1;
          animation: glitch-scan 1.5s linear infinite;
        }
        .cinematic-noise {
          background-image: repeating-radial-gradient(circle at 17% 32%, rgba(255,255,255,0.01), transparent 1px),
                            repeating-radial-gradient(circle at 83% 68%, rgba(255,255,255,0.01), transparent 1px);
          background-size: 4px 4px;
          mix-blend-mode: overlay;
        }
        .input-glow-transition:focus {
          box-shadow: 0 0 10px rgba(123,209,250,0.25), 0 0 20px rgba(192,129,255,0.1);
          border-color: #c081ff;
        }
      `}</style>

      {/* Prominent Ambient Background Logo shifted further to the right */}
      <div
        className="absolute inset-0 z-0 bg-contain bg-[70%_center] bg-no-repeat bg-organic-fx opacity-60 pointer-events-none transition-all duration-700"
        style={{ backgroundImage: 'url("https://lh3.googleusercontent.com/aida-public/AB6AXuDIz67IdTDiYp7MjItWUBFhc_RkRt-1HodYienmDame2oUmEsIYHZBDf_z0z7WuLFjKNuBlqjURtDTZWmIwwaWkdSEroTc9AOdypr_ZrEP_deFX3LV_9BJfriLrIvqn1ciH42jmkT81H6n6TW6RQ2qgf6S6OncRW9LcuNmhS0J3Csxw7yKX6qmHA4IYmVfGGwBH9NksYbdlwqna5IvW8q5yOi4tsT-Q39AkUxp5SWcbAV7OyDcE0YifvscTLDBBUV_RWLYiMSh_M8fn")' }}
      />

      <WebGLSpaceBackground />

      {/* Constellation Grid */}
      <div className="constellation-grid absolute inset-0 z-0 pointer-events-none"
        style={{ '--grid-opacity': '0.10' }}
      />

      {/* Gradient Vignette */}
      <div className="absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,#040e21_100%)] pointer-events-none" />

      {/* Cinematic Noise */}
      <div className="absolute inset-0 z-50 pointer-events-none cinematic-noise" />

      {/* Ultra-transparent Left Login Panel */}
      <main className="relative z-10 w-full max-w-md p-12 bg-white/[0.002] border-r border-white/[0.02] shadow-[10px_0_30px_rgba(0,0,0,0.2)] flex flex-col gap-8 min-h-screen justify-center animate-shimmer slide-in-left panel-organic-fx">

        {/* Header */}
        <header className="text-center flex flex-col items-center gap-2 fade-in-up delay-100">
          <div className="w-16 h-16 rounded-full bg-(--color-accent)/10 flex items-center justify-center mb-4 border border-(--color-accent)/20 shadow-[0_0_20px_var(--color-accent-glow)] animate-pulse" style={{ animationDuration: '4s' }}>
            <Fingerprint className="w-8 h-8 text-(--color-accent)" />
          </div>
          <h1 className="text-[32px] tracking-tighter text-white drop-shadow-[0_0_8px_var(--color-accent-glow)] uppercase" style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800 }}>
            SONIC SYNC
          </h1>
          <p className="font-mono text-[9px] text-(--color-dim)/70 uppercase tracking-[0.2em] pl-0">
            Secure Link Establishment
          </p>
        </header>

        {/* Form */}
        <form className="flex flex-col gap-8 mt-4" onSubmit={(e) => { e.preventDefault(); onLogin(); }}>
          <div className="flex flex-col gap-2 fade-in-up delay-200">
            <label className="text-[12px] text-(--color-muted) flex items-center gap-2 font-bold font-mono uppercase tracking-wider" htmlFor="gqualize-id">
              <Fingerprint className="w-4 h-4 text-(--color-accent)" />
              GQUALIZE ID
            </label>
            <div className="relative">
              <input
                id="gqualize-id"
                type="text"
                placeholder="Introduce secuencia alfanumérica"
                defaultValue="ADMIN_SONIC_SYNC"
                className="w-full bg-white/[0.03] border border-white/10 rounded-(--radius-md) px-4 py-4 text-white font-body text-[16px] focus:outline-none transition-all duration-300 placeholder-(--color-dim)/30 input-glow-transition"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 fade-in-up delay-300">
            <div className="flex justify-between items-center">
              <label className="text-[12px] text-(--color-muted) flex items-center gap-2 font-bold font-mono uppercase tracking-wider" htmlFor="access-key">
                <Key className="w-4 h-4 text-(--color-accent)" />
                Llave de Acceso
              </label>
              <a href="#" className="text-[12px] text-(--color-accent) hover:text-white transition-colors font-bold font-mono uppercase tracking-wider">¿Desencriptar?</a>
            </div>
            <div className="relative">
              <input
                id="access-key"
                type="password"
                placeholder="••••••••••••"
                defaultValue="DEMO_KEY"
                className="w-full bg-white/[0.03] border border-white/10 rounded-(--radius-md) px-4 py-4 text-white font-body text-[16px] focus:outline-none transition-all duration-300 placeholder-(--color-dim)/30 tracking-widest input-glow-transition"
              />
            </div>
          </div>

          {/* Action */}
          <div className="mt-2 fade-in-up delay-400">
            <button
              type="submit"
              className="w-full bg-linear-to-r from-(--color-accent) to-(--color-tertiary) text-black font-black font-mono text-xs tracking-widest uppercase py-4 rounded-(--radius-md) shadow-[0_0_20px_var(--color-accent-glow)] hover:shadow-[0_0_30px_rgba(192,129,255,0.4)] hover:scale-[1.02] active:scale-[0.98] transition-all duration-300 flex items-center justify-center gap-2 group btn-glitch cursor-pointer"
            >
              Inicializar Enlace
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="text-center mt-4 fade-in-up delay-400">
            <p className="text-[11px] text-(--color-dim)/70 font-mono uppercase tracking-wider">
              ¿Nodo no registrado? <a href="#" className="text-(--color-tertiary) hover:text-white transition-colors font-semibold pl-1">Solicitar Acceso</a>
            </p>
          </div>
        </form>
      </main>
    </div>
  );
}
