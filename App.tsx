
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { GoogleGenAI, Modality } from '@google/genai';
import { SYSTEM_INSTRUCTION, VOICE_NAME, SAMPLE_RATE_IN, SAMPLE_RATE_OUT } from './constants';
import { encodePcmToBase64 } from './services/audio-utils';
import Visualizer from './components/Visualizer';

async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

const App: React.FC = () => {
  const [status, setStatus] = useState('DISCONNECTED');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [volume, setVolume] = useState(0);

  const audioContextInRef = useRef<AudioContext | null>(null);
  const audioContextOutRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const activeSessionRef = useRef<any>(null);
  const isManuallyClosingRef = useRef(false);
  const isSessionReadyRef = useRef(false);
  const isConnectingRef = useRef(false);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const retryCountRef = useRef(0);
  const connectionWatchdogRef = useRef<number | null>(null);
  const reconnectionTimeoutRef = useRef<number | null>(null);
  const MAX_RETRIES = 5;

  const cleanupAssistant = useCallback(async () => {
    isSessionReadyRef.current = false;
    isConnectingRef.current = false;
    
    if (connectionWatchdogRef.current) {
      window.clearTimeout(connectionWatchdogRef.current);
      connectionWatchdogRef.current = null;
    }

    if (reconnectionTimeoutRef.current) {
      window.clearTimeout(reconnectionTimeoutRef.current);
      reconnectionTimeoutRef.current = null;
    }

    if (activeSessionRef.current) {
      try {
        activeSessionRef.current.close();
      } catch (e) {}
      activeSessionRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    activeSourcesRef.current.forEach(source => {
      try { source.stop(); } catch (e) {}
    });
    activeSourcesRef.current.clear();
    
    sessionPromiseRef.current = null;
    nextStartTimeRef.current = 0;
    setIsSpeaking(false);
    setVolume(0);
  }, []);

  const stopTalking = useCallback(() => {
    activeSourcesRef.current.forEach(source => {
      try { source.stop(); } catch (e) {}
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsSpeaking(false);
    setVolume(0);
  }, []);

  const handleReconnection = useCallback(() => {
    if (isManuallyClosingRef.current) {
      setStatus('DISCONNECTED');
      return;
    }
    
    cleanupAssistant();
    
    if (retryCountRef.current < MAX_RETRIES) {
      retryCountRef.current++;
      setStatus('CONNECTING');
      
      const delay = Math.min(1000 * Math.pow(1.5, retryCountRef.current), 10000);
      reconnectionTimeoutRef.current = window.setTimeout(() => {
        if (!isManuallyClosingRef.current) startAssistant();
      }, delay);
    } else {
      setStatus('ERROR');
    }
  }, [cleanupAssistant]);

  const startAssistant = async () => {
    if (isConnectingRef.current) return;
    isConnectingRef.current = true;

    try {
      await cleanupAssistant();
      isManuallyClosingRef.current = false;
      setStatus('CONNECTING');

      if (!audioContextInRef.current) audioContextInRef.current = new AudioContext({ sampleRate: SAMPLE_RATE_IN });
      if (!audioContextOutRef.current) audioContextOutRef.current = new AudioContext({ sampleRate: SAMPLE_RATE_OUT });

      if (audioContextInRef.current.state === 'suspended') await audioContextInRef.current.resume();
      if (audioContextOutRef.current.state === 'suspended') await audioContextOutRef.current.resume();

      const currentStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = currentStream;

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const currentSessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: SYSTEM_INSTRUCTION,
          tools: [{ googleSearch: {} }],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } } }
        },
        callbacks: {
          onopen: () => {
            if (sessionPromiseRef.current !== currentSessionPromise) return;
            if (connectionWatchdogRef.current) {
              window.clearTimeout(connectionWatchdogRef.current);
              connectionWatchdogRef.current = null;
            }
            setStatus('CONNECTED');
            retryCountRef.current = 0;
            isConnectingRef.current = false;
            currentSessionPromise.then(session => {
              activeSessionRef.current = session;
              isSessionReadyRef.current = true;
              setTimeout(() => {
                if (isSessionReadyRef.current && activeSessionRef.current === session) {
                  session.sendRealtimeInput({ text: "System online. Initiate introductory greeting." });
                }
              }, 500);
            });
            try {
              const source = audioContextInRef.current!.createMediaStreamSource(currentStream);
              const processor = audioContextInRef.current!.createScriptProcessor(4096, 1, 1); 
              processorRef.current = processor;
              source.connect(processor);
              processor.connect(audioContextInRef.current!.destination);
              processor.onaudioprocess = (e) => {
                if (!isSessionReadyRef.current || !activeSessionRef.current) return;
                const inputData = e.inputBuffer.getChannelData(0);
                const base64 = encodePcmToBase64(inputData);
                try {
                  activeSessionRef.current.sendRealtimeInput({ 
                    media: { data: base64, mimeType: "audio/pcm;rate=16000" } 
                  });
                } catch (err) {}
              };
            } catch (e) {
              setStatus('ERROR');
            }
          },
          onmessage: async (message) => {
            const base64Data = message.serverContent?.modelTurn?.parts?.find(p => p.inlineData)?.inlineData?.data;
            if (base64Data) handleIncomingAudio(base64Data);
            if (message.serverContent?.interrupted) stopTalking();
            if (message.toolCall) {
              for (const fc of message.toolCall.functionCalls) {
                if (activeSessionRef.current) {
                   activeSessionRef.current.sendToolResponse({
                     functionResponses: [{
                       id: fc.id,
                       name: fc.name,
                       response: { result: "Success" }
                     }]
                   });
                }
              }
            }
          },
          onclose: (e) => {
            isSessionReadyRef.current = false;
            isConnectingRef.current = false;
            activeSessionRef.current = null;
            if (!isManuallyClosingRef.current) handleReconnection();
            else setStatus('DISCONNECTED');
          },
          onerror: (err) => {
            isSessionReadyRef.current = false;
            isConnectingRef.current = false;
            if (!isManuallyClosingRef.current) handleReconnection();
          }
        }
      });
      sessionPromiseRef.current = currentSessionPromise;
      connectionWatchdogRef.current = window.setTimeout(() => {
        if (!isSessionReadyRef.current && status === 'CONNECTING') {
          isConnectingRef.current = false;
          handleReconnection();
        }
      }, 20000);
    } catch (err: any) {
      isConnectingRef.current = false;
      setStatus('ERROR');
    }
  };

  const handleIncomingAudio = async (base64Data: string) => {
    setIsSpeaking(true);
    const ctx = audioContextOutRef.current!;
    if (!analyserRef.current) {
      analyserRef.current = ctx.createAnalyser();
      analyserRef.current.fftSize = 256;
      analyserRef.current.connect(ctx.destination);
    }
    const bytes = decodeBase64(base64Data);
    const audioBuffer = await decodeAudioData(bytes, ctx, SAMPLE_RATE_OUT, 1);
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyserRef.current);
    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsSpeaking(false);
        setVolume(0);
      }
    };
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    const updateVolume = () => {
      if (isSpeaking && activeSourcesRef.current.has(source)) {
        analyserRef.current?.getByteFrequencyData(dataArray);
        setVolume(dataArray.reduce((a, b) => a + b) / dataArray.length);
        requestAnimationFrame(updateVolume);
      }
    };
    updateVolume();
    nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += audioBuffer.duration;
  };

  const handleReactorClick = () => {
    if (status === 'DISCONNECTED' || status === 'ERROR') {
      retryCountRef.current = 0;
      startAssistant();
    } else {
      isManuallyClosingRef.current = true;
      cleanupAssistant();
      setStatus('DISCONNECTED');
    }
  };

  return (
    <div className="h-screen w-screen bg-[#020617] flex flex-col items-center justify-center font-sans text-white p-4 relative overflow-hidden">
      {/* Cinematic Ambience */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-30">
        <div className="absolute top-[-20%] left-[-20%] w-[60%] h-[60%] bg-cyan-600/10 blur-[180px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-blue-600/10 blur-[180px] rounded-full" />
      </div>

      <header className="text-center mb-16 md:mb-24 z-20">
        <h1 className="text-8xl md:text-[12rem] font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-b from-white via-cyan-100 to-cyan-500 drop-shadow-[0_0_60px_rgba(6,182,212,0.4)] transition-all duration-1000 select-none">JARVIS</h1>
      </header>

      {/* CORE ARC REACTOR BUTTON */}
      <div className="relative flex flex-col items-center justify-center z-20">
        <button 
          onClick={handleReactorClick}
          className={`group relative transition-all duration-1000 ease-out outline-none border-none bg-transparent p-0 ${
            status === 'CONNECTED' ? 'scale-110' : 'hover:scale-105 active:scale-95'
          }`}
        >
          <Visualizer isSpeaking={isSpeaking} status={status} volume={volume} />
          
          {/* Interaction Prompt Overlay (Extremely Subtle) */}
          <div className="absolute inset-0 rounded-full bg-cyan-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none" />
        </button>

        {/* Dynamic Connection Indicator */}
        <div className="mt-12 md:mt-16 h-4 flex items-center justify-center gap-3 opacity-30 transition-opacity duration-500">
          {status === 'CONNECTED' && (
            <>
              <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
              <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
              <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-bounce" />
            </>
          )}
          {status === 'CONNECTING' && (
             <div className="w-32 h-[1px] bg-gradient-to-r from-transparent via-cyan-500 to-transparent animate-pulse" />
          )}
        </div>
      </div>
    </div>
  );
};

export default App;