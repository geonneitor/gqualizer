import React, { useEffect, useRef } from 'react';
import { Fingerprint, Key, ArrowRight, Activity } from 'lucide-react';
import { motion } from 'framer-motion';

const WebGLSpaceBackground = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: "high-performance" });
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
      
      // Simple noise function
      float random(vec2 st) {
          return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123);
      }

      void main() {
        vec2 uv = v_texCoord;
        
        // Deep space base
        vec3 color = vec3(0.01, 0.02, 0.05); 
        
        // Nebula clouds
        float shimmer = sin(uv.x * 3.0 + u_time * 0.2) * cos(uv.y * 2.0 - u_time * 0.15);
        shimmer += sin(uv.y * 5.0 - u_time * 0.1) * cos(uv.x * 4.0 + u_time * 0.25);
        
        // Add subtle cyan and purple hues
        vec3 nebulaColor = vec3(0.0, 0.5, 0.8) * max(0.0, shimmer) * 0.3; 
        nebulaColor += vec3(0.4, 0.0, 0.6) * max(0.0, -shimmer) * 0.2;
        
        color += nebulaColor;

        // Subtle pulsing grid lines
        float gridX = abs(fract(uv.x * 20.0 + u_time * 0.05) - 0.5);
        float gridY = abs(fract(uv.y * 10.0 - u_time * 0.02) - 0.5);
        float grid = (1.0 - smoothstep(0.0, 0.05, gridX)) + (1.0 - smoothstep(0.0, 0.05, gridY));
        color += grid * vec3(0.1, 0.3, 0.5) * 0.1 * (sin(u_time) * 0.5 + 0.5);

        // Add some noise for texture
        color += random(uv + u_time) * 0.02;

        gl_FragColor = vec4(color, 1.0);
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
    
    const resizeCanvas = () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
    }
    
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    const render = () => {
      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform1f(timeLoc, (Date.now() - startTime) / 1000.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      animationFrameId = requestAnimationFrame(render);
    };
    
    animationFrameId = requestAnimationFrame(render);
    
    return () => {
      window.removeEventListener('resize', resizeCanvas);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 z-0 w-full h-full" />;
};

export default function LoginScreen({ onLogin }) {
  // Original logo requested by user
  const logoUrl = "https://lh3.googleusercontent.com/aida-public/AB6AXuDIz67IdTDiYp7MjItWUBFhc_RkRt-1HodYienmDame2oUmEsIYHZBDf_z0z7WuLFjKNuBlqjURtDTZWmIwwaWkdSEroTc9AOdypr_ZrEP_deFX3LV_9BJfriLrIvqn1ciH42jmkT81H6n6TW6RQ2qgf6S6OncRW9LcuNmhS0J3Csxw7yKX6qmHA4IYmVfGGwBH9NksYbdlwqna5IvW8q5yOi4tsT-Q39AkUxp5SWcbAV7OyDcE0YifvscTLDBBUV_RWLYiMSh_M8fn";

  return (
    <div className="min-h-screen bg-(--color-background) text-foreground font-body relative overflow-hidden flex items-center justify-center antialiased">
      
      {/* 1. Base Layer: WebGL Deep Space */}
      <WebGLSpaceBackground />

      {/* 2. Middle Layer: Floating Logo */}
      <div className="absolute right-0 top-0 bottom-0 w-1/2 flex items-center justify-center pointer-events-none z-10 hidden lg:flex">
        <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 0.8, scale: 1 }}
            transition={{ duration: 2, ease: "easeOut" }}
            className="relative w-full max-w-[800px] aspect-square"
        >
            {/* The Logo Image */}
            <motion.img 
                src={logoUrl} 
                alt="GQUALIZE Logo"
                className="w-full h-full object-contain filter drop-shadow-[0_0_50px_rgba(123,209,250,0.2)]"
                animate={{ 
                    y: [0, -15, 0],
                    rotate: [0, 1, -1, 0]
                }}
                transition={{ 
                    duration: 12, 
                    repeat: Infinity,
                    ease: "easeInOut"
                }}
            />
            {/* Overlay gradient to blend it into the dark background */}
             <div className="absolute inset-0 bg-gradient-to-r from-(--color-background) via-transparent to-transparent z-20 mix-blend-multiply opacity-80" />
        </motion.div>
      </div>

      {/* 3. Top Layer: Vignette & Noise */}
      <div className="absolute inset-0 z-20 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(4,14,33,0.8)_100%)] pointer-events-none" />
      <div className="absolute inset-0 z-30 pointer-events-none crt-overlay opacity-30" />

      {/* 4. Foreground: Login Panel */}
      <div className="relative z-40 w-full flex flex-col lg:flex-row h-screen">
          
        {/* Left Side: Form Container */}
        <div className="w-full lg:w-1/2 h-full flex flex-col items-center justify-center p-6 lg:p-12 relative">
            
            {/* Premium Glassmorphism Panel */}
            <motion.main 
                initial={{ opacity: 0, x: -50 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                className="w-full max-w-md glass-l2 rounded-[24px] p-10 flex flex-col gap-10 shadow-[0_30px_60px_rgba(0,0,0,0.4),0_0_40px_rgba(123,209,250,0.1)] relative overflow-hidden group"
            >
                {/* Subtle sweeping highlight inside the panel */}
                <div className="absolute inset-0 bg-gradient-to-tr from-white/[0.02] to-transparent pointer-events-none" />
                <div className="absolute -inset-[100%] bg-gradient-to-r from-transparent via-white/[0.04] to-transparent rotate-45 translate-x-[-100%] group-hover:translate-x-[200%] transition-transform duration-[3s] ease-in-out pointer-events-none" />

                {/* Header */}
                <header className="text-center flex flex-col items-center gap-3 relative z-10">
                    <motion.div 
                        animate={{ boxShadow: ['0 0 15px var(--color-accent-dim)', '0 0 30px var(--color-accent-glow)', '0 0 15px var(--color-accent-dim)'] }}
                        transition={{ duration: 4, repeat: Infinity }}
                        className="w-16 h-16 rounded-full bg-(--color-surface-bright)/50 flex items-center justify-center mb-2 border border-(--color-accent)/30 backdrop-blur-md"
                    >
                        <Activity className="w-8 h-8 text-(--color-accent)" />
                    </motion.div>
                    
                    <h1 className="text-6xl tracking-wide text-white font-display drop-shadow-[0_2px_10px_rgba(255,255,255,0.2)]">
                        Gqualize
                    </h1>
                    <div className="flex items-center gap-2">
                         <div className="w-2 h-2 rounded-full bg-(--color-accent) animate-pulse shadow-[0_0_8px_var(--color-accent)]" />
                         <p className="font-mono text-[10px] text-(--color-accent) uppercase tracking-[0.2em]">
                            Secure Link Establishment
                        </p>
                    </div>
                </header>

                {/* Form */}
                <form className="flex flex-col gap-6 relative z-10" onSubmit={(e) => { e.preventDefault(); onLogin(); }}>
                    
                    {/* ID Input */}
                    <div className="flex flex-col gap-2 group/input">
                        <label className="text-[11px] text-(--color-dim) flex items-center gap-2 font-mono uppercase tracking-widest font-bold transition-colors group-focus-within/input:text-(--color-accent)" htmlFor="gqualize-id">
                            <Fingerprint className="w-4 h-4 opacity-70" />
                            Identity Hash
                        </label>
                        <div className="relative">
                            <input
                                id="gqualize-id"
                                type="text"
                                placeholder="Enter sequence"
                                defaultValue="ADMIN_SONIC_SYNC"
                                className="w-full bg-[#071328]/80 border border-white/5 rounded-xl px-5 py-4 text-white font-mono text-[14px] focus:outline-none focus:border-(--color-accent)/50 focus:bg-[#071328] focus:shadow-[0_0_20px_var(--color-accent-dim)] transition-all duration-300 placeholder-(--color-dim)/40 backdrop-blur-md tracking-wider"
                            />
                        </div>
                    </div>

                    {/* Key Input */}
                    <div className="flex flex-col gap-2 group/input">
                        <div className="flex justify-between items-center">
                            <label className="text-[11px] text-(--color-dim) flex items-center gap-2 font-mono uppercase tracking-widest font-bold transition-colors group-focus-within/input:text-(--color-tertiary)" htmlFor="access-key">
                                <Key className="w-4 h-4 opacity-70" />
                                Access Key
                            </label>
                            <span className="text-[9px] text-(--color-dim)/50 font-mono tracking-widest uppercase hover:text-(--color-tertiary) cursor-pointer transition-colors">Decrypt?</span>
                        </div>
                        <div className="relative">
                            <input
                                id="access-key"
                                type="password"
                                placeholder="••••••••••••"
                                defaultValue="DEMO_KEY"
                                className="w-full bg-[#071328]/80 border border-white/5 rounded-xl px-5 py-4 text-white font-mono text-[16px] focus:outline-none focus:border-(--color-tertiary)/50 focus:bg-[#071328] focus:shadow-[0_0_20px_rgba(192,129,255,0.15)] transition-all duration-300 placeholder-(--color-dim)/40 backdrop-blur-md tracking-widest"
                            />
                        </div>
                    </div>

                    {/* Action Button */}
                    <div className="mt-6">
                        <button
                            type="submit"
                            className="relative w-full h-[56px] rounded-xl font-mono text-xs font-bold tracking-[0.2em] uppercase text-[#001c29] overflow-hidden group/btn cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
                        >
                            {/* Button Background Gradient */}
                            <div className="absolute inset-0 bg-gradient-to-r from-(--color-accent) to-(--color-primary-container) transition-all duration-300 group-hover/btn:brightness-110" />
                            
                            {/* Inner glow/shadow for depth */}
                            <div className="absolute inset-0 shadow-[inset_0_1px_1px_rgba(255,255,255,0.4),inset_0_-2px_4px_rgba(0,0,0,0.2)] rounded-xl pointer-events-none" />
                            
                            {/* Hover effect sweep */}
                            <div className="absolute top-0 -left-[100%] w-1/2 h-full bg-gradient-to-r from-transparent via-white/40 to-transparent skew-x-[-20deg] group-hover/btn:left-[200%] transition-all duration-700 ease-out pointer-events-none" />

                            <span className="relative z-10 flex items-center justify-center gap-3 w-full h-full">
                                Initialize Link
                                <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                            </span>
                        </button>
                    </div>

                    <div className="text-center mt-2">
                        <p className="text-[10px] text-(--color-dim)/60 font-mono uppercase tracking-widest">
                            Unregistered Node? <a href="#" className="text-(--color-accent) hover:text-white transition-colors">Request Access</a>
                        </p>
                    </div>
                </form>
            </motion.main>
        </div>
        
        {/* Right Side: Empty space to let the logo breathe (handled by absolute pos above) */}
        <div className="hidden lg:block w-1/2 h-full" />
      </div>
    </div>
  );
}
