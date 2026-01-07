
import React from 'react';

interface VisualizerProps {
  isSpeaking: boolean;
  status: string;
  volume: number;
}

const Visualizer: React.FC<VisualizerProps> = ({ isSpeaking, status, volume }) => {
  const isConnected = status === 'CONNECTED';
  const isConnecting = status === 'CONNECTING';
  const isError = status === 'ERROR';
  const isDisconnected = status === 'DISCONNECTED';
  
  const isActive = isConnected || isSpeaking;
  const scale = 1 + (volume / 255) * 0.25;
  const coreBrightness = isConnected ? (0.8 + (volume / 255) * 0.5) : 0.4;

  return (
    <div className="relative flex items-center justify-center w-80 h-80 select-none">
      {/* Floor Glow Reflection */}
      <div 
        className="absolute bottom-[-20px] w-64 h-8 bg-cyan-500/20 blur-xl rounded-[100%] transition-opacity duration-700"
        style={{ opacity: isActive ? 0.6 : (isConnecting ? 0.3 : 0.1) }}
      />

      {/* Main Container */}
      <div className="relative w-full h-full flex items-center justify-center">
        
        {/* Outer Circular Frame */}
        <div className={`absolute inset-0 border-[1px] rounded-full scale-[1.05] transition-colors duration-700 ${
          isError ? 'border-red-500/20' : 'border-cyan-500/10'
        }`} />
        
        {/* SVG Layers for Complex Ring Geometry */}
        <svg className="absolute w-full h-full overflow-visible" viewBox="0 0 100 100">
          <defs>
            <filter id="glow">
              <feGaussianBlur stdDeviation="1.5" result="coloredBlur"/>
              <feMerge>
                <feMergeNode in="coloredBlur"/>
                <feMergeNode in="SourceGraphic"/>
              </feMerge>
            </filter>
            <filter id="strongGlow">
              <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
              <feMerge>
                <feMergeNode in="coloredBlur"/>
                <feMergeNode in="SourceGraphic"/>
              </feMerge>
            </filter>
          </defs>

          {/* Background Outer Ring */}
          <circle cx="50" cy="50" r="48" fill="none" stroke={isError ? "rgba(239, 68, 68, 0.05)" : "rgba(34, 211, 238, 0.05)"} strokeWidth="0.5" />
          
          {/* Rotating Segmented Rings */}
          <g className={`${isConnecting ? 'animate-[spin_4s_linear_infinite]' : 'animate-[spin_20s_linear_infinite]'} origin-center transition-all duration-1000`}>
             <circle 
              cx="50" cy="50" r="44" 
              fill="none" 
              stroke={isError ? "rgba(239, 68, 68, 0.2)" : "rgba(34, 211, 238, 0.2)"} 
              strokeWidth="1.5" 
              strokeDasharray="0.5 4" 
            />
          </g>

          <g className={`${isConnecting ? 'animate-[spin_2s_linear_reverse_infinite]' : 'animate-[spin_15s_linear_reverse_infinite]'} origin-center transition-all duration-1000`}>
            <circle 
              cx="50" cy="50" r="40" 
              fill="none" 
              stroke={isError ? "rgba(239, 68, 68, 0.4)" : "rgba(34, 211, 238, 0.4)"} 
              strokeWidth="2" 
              strokeDasharray="20 15" 
              filter="url(#glow)"
            />
          </g>

          <g className={`${isConnecting ? 'animate-[spin_1s_linear_infinite]' : 'animate-[spin_10s_linear_infinite]'} origin-center transition-all duration-1000`}>
            <circle 
              cx="50" cy="50" r="32" 
              fill="none" 
              stroke={isError ? "rgba(239, 68, 68, 0.6)" : "rgba(34, 211, 238, 0.6)"} 
              strokeWidth="4" 
              strokeDasharray="45 5 15 5" 
              filter="url(#glow)"
            />
          </g>

          <circle 
            cx="50" cy="50" r="26" 
            fill="none" 
            stroke={isError ? "rgba(239, 68, 68, 0.15)" : "rgba(34, 211, 238, 0.15)"} 
            strokeWidth="1" 
            strokeDasharray="1 2" 
          />
        </svg>

        {/* Central Reactor Core */}
        <div 
          className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300 ${
            (isDisconnected || isError) ? 'hover:scale-105 active:scale-95' : ''
          }`}
          style={{ transform: `scale(${isSpeaking ? scale : 1})` }}
        >
          {/* Inner Pulsing Rings */}
          <div className={`absolute inset-0 border-2 rounded-full transition-colors duration-700 ${
            isError ? 'border-red-500/30' : (isConnecting ? 'border-cyan-400 animate-pulse' : 'border-cyan-400/30')
          }`} />
          <div className={`absolute inset-2 border rounded-full transition-colors duration-700 ${
            isError ? 'border-red-500/20' : 'border-cyan-400/20'
          }`} />
          
          {/* The Core */}
          <div 
            className={`w-12 h-12 rounded-full transition-all duration-500 ${
              isDisconnected || isError ? 'animate-pulse' : ''
            } ${isError ? 'bg-red-400' : 'bg-white'}`}
            style={{ 
              boxShadow: isError 
                ? `0 0 30px rgba(239, 68, 68, 0.8), 0 0 60px rgba(239, 68, 68, 0.4)`
                : isConnected 
                  ? `0 0 ${10 + (volume / 10)}px #fff, 0 0 ${25 + (volume / 5)}px rgba(34, 211, 238, 0.8), 0 0 ${50 + (volume / 2)}px rgba(34, 211, 238, 0.4)`
                  : `0 0 15px rgba(34, 211, 238, 0.3)`,
              opacity: (isConnected || isConnecting) ? coreBrightness : 0.4
            }}
          />

          {/* Mechanical Fins */}
          {[...Array(3)].map((_, i) => (
            <div 
              key={i} 
              className="absolute w-full h-full" 
              style={{ transform: `rotate(${i * 120}deg)` }}
            >
              <div 
                className={`w-12 h-6 border-t-4 absolute top-[-4px] left-1/2 -translate-x-1/2 rounded-full transition-colors duration-700 ${
                  isError ? 'border-red-500/40' : 'border-cyan-400/40'
                }`}
                style={{ clipPath: 'inset(0 0 50% 0)' }}
              />
            </div>
          ))}
        </div>

        {/* Tech Indicators */}
        <div className="absolute w-full h-full opacity-30">
          <div className={`absolute top-2 left-1/2 -translate-x-1/2 w-4 h-[2px] transition-colors ${isError ? 'bg-red-400' : 'bg-cyan-400'}`} />
          <div className={`absolute bottom-2 left-1/2 -translate-x-1/2 w-4 h-[2px] transition-colors ${isError ? 'bg-red-400' : 'bg-cyan-400'}`} />
          <div className={`absolute top-1/2 left-2 -translate-y-1/2 h-4 w-[2px] transition-colors ${isError ? 'bg-red-400' : 'bg-cyan-400'}`} />
          <div className={`absolute top-1/2 right-2 -translate-y-1/2 h-4 w-[2px] transition-colors ${isError ? 'bg-red-400' : 'bg-cyan-400'}`} />
        </div>

      </div>
    </div>
  );
};

export default Visualizer;
