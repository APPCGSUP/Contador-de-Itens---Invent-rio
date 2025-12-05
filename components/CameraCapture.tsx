import React, { useRef, useState, useEffect, useCallback } from 'react';
import { X, Upload, RefreshCw, AlertTriangle, Image as ImageIcon, CameraOff } from 'lucide-react';

interface CameraCaptureProps {
  onCapture: (imageBase64: string) => void;
  onClose: () => void;
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({ onCapture, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [error, setError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [noCameraMode, setNoCameraMode] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
  };

  const startCamera = useCallback(async () => {
    setIsInitializing(true);
    setError(null);
    setNoCameraMode(false);
    stopStream();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setNoCameraMode(true);
      setIsInitializing(false);
      return;
    }

    try {
      // Constraints strategy: From specific/high-quality to generic/low-quality
      const constraintsSets: MediaStreamConstraints[] = [
        // 1. High Res (Ideal)
        { 
          video: { 
            facingMode: { ideal: facingMode }, 
            width: { ideal: 3840 }, 
            height: { ideal: 2160 } 
          } 
        },
        // 2. Full HD (Ideal)
        { 
          video: { 
            facingMode: { ideal: facingMode }, 
            width: { ideal: 1920 }, 
            height: { ideal: 1080 } 
          } 
        },
        // 3. Facing Mode Only (Ideal - avoiding strict constraint)
        { 
          video: { facingMode: { ideal: facingMode } } 
        },
        // 4. Fallback (Any video device)
        { 
          video: true 
        }
      ];

      let newStream: MediaStream | null = null;
      let lastError: any = null;

      for (const constraints of constraintsSets) {
        try {
          newStream = await navigator.mediaDevices.getUserMedia(constraints);
          if (newStream) break; 
        } catch (err: any) {
          lastError = err;
          // If permission denied, stop trying immediately to avoid spamming the user or console
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
             throw err;
          }
        }
      }

      if (newStream) {
        streamRef.current = newStream;
        if (videoRef.current) {
          videoRef.current.srcObject = newStream;
        }
      } else {
        // Handle specific "Requested device not found" which usually means no camera
        if (lastError && (lastError.name === 'NotFoundError' || lastError.name === 'DevicesNotFoundError' || lastError.message?.includes('device not found'))) {
           setNoCameraMode(true);
           return;
        }
        throw lastError || new Error("Nenhuma câmera encontrada.");
      }

    } catch (err: any) {
      console.warn("Camera init error:", err);
      
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setNoCameraMode(true);
      } else if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError("Permissão de câmera negada. Por favor, permita o acesso ou use o upload.");
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        setError("A câmera está em uso por outro aplicativo.");
      } else {
        setError("Erro ao acessar câmera: " + (err.message || "Desconhecido"));
      }
    } finally {
      setIsInitializing(false);
    }
  }, [facingMode]);

  useEffect(() => {
    startCamera();
    return () => stopStream();
  }, [startCamera]);

  const handleCapture = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      
      const MAX_DIMENSION = 2400; 
      let w = video.videoWidth;
      let h = video.videoHeight;

      if (w > MAX_DIMENSION || h > MAX_DIMENSION) {
        const ratio = w / h;
        if (w > h) {
          w = MAX_DIMENSION;
          h = w / ratio;
        } else {
          h = MAX_DIMENSION;
          w = h * ratio;
        }
      }
      
      canvas.width = w;
      canvas.height = h;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(video, 0, 0, w, h);
        const imageBase64 = canvas.toDataURL('image/jpeg', 0.95);
        onCapture(imageBase64);
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        onCapture(result);
      };
      reader.readAsDataURL(file);
    }
  };

  const toggleCamera = () => {
    setFacingMode(prev => prev === 'user' ? 'environment' : 'user');
  };

  // Render "No Camera" Mode specifically
  if (noCameraMode) {
    return (
      <div className="fixed inset-0 bg-[#0f1012] z-50 flex flex-col font-sans">
        <div className="absolute top-0 left-0 w-full z-20 p-4 flex justify-end">
          <button onClick={onClose} className="bg-white/10 p-2 rounded-full text-white hover:bg-white/20">
            <X size={24} />
          </button>
        </div>
        
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
           <div className="w-24 h-24 bg-gray-800 rounded-full flex items-center justify-center mb-6 border border-gray-700">
              <CameraOff size={40} className="text-gray-400" />
           </div>
           <h2 className="text-2xl font-bold text-white mb-2">Câmera Não Detectada</h2>
           <p className="text-gray-400 mb-8 max-w-xs">
             Não encontramos uma câmera neste dispositivo. Use uma foto da sua galeria para realizar a contagem.
           </p>
           
           <label className="bg-[#22c55e] hover:bg-[#16a34a] text-black px-8 py-4 rounded-xl cursor-pointer flex items-center gap-3 font-bold transition-transform active:scale-95 shadow-lg shadow-green-900/20 w-full max-w-sm justify-center">
              <ImageIcon size={24} />
              Escolher da Galeria
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
           </label>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col font-sans">
      <div className="absolute top-0 left-0 w-full z-20 p-4 flex justify-end">
        <button 
          onClick={onClose}
          className="bg-black/40 p-2 rounded-full text-white backdrop-blur-md hover:bg-black/60"
        >
          <X size={24} />
        </button>
      </div>

      <div className="relative flex-1 bg-[#1a1b1e] flex items-center justify-center overflow-hidden">
        {isInitializing ? (
           <div className="text-white flex flex-col items-center animate-pulse">
              <div className="w-12 h-12 border-4 border-[#22c55e] border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="text-sm font-medium">Iniciando câmera...</p>
           </div>
        ) : error ? (
          <div className="text-white text-center p-8 max-w-sm">
            <div className="mb-6 bg-red-500/10 p-5 rounded-2xl border border-red-500/20 flex flex-col items-center">
               <AlertTriangle className="text-red-400 mb-2" size={32} />
               <p className="text-red-200 font-medium text-sm">{error}</p>
            </div>
            <label className="bg-[#22c55e] hover:bg-[#16a34a] text-black px-6 py-4 rounded-xl cursor-pointer w-full flex items-center justify-center gap-3 font-bold transition-transform active:scale-95 shadow-lg shadow-green-900/20">
              <ImageIcon size={20} />
              Escolher Foto da Galeria
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        ) : (
          <video 
            ref={videoRef} 
            autoPlay 
            playsInline 
            muted
            className="w-full h-full object-cover"
          />
        )}
        
        {!error && !isInitializing && (
          <div className="absolute inset-0 pointer-events-none">
             <div className="w-full h-full opacity-20 flex">
                <div className="flex-1 border-r border-white"></div>
                <div className="flex-1 border-r border-white"></div>
                <div className="flex-1"></div>
             </div>
             <div className="absolute inset-0 flex flex-col">
                <div className="flex-1 border-b border-white opacity-20"></div>
                <div className="flex-1 border-b border-white opacity-20"></div>
                <div className="flex-1"></div>
             </div>
             <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 border border-white/30 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.4)] transition-all">
                <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-[#22c55e] -mt-1 -ml-1 rounded-tl-lg"></div>
                <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-[#22c55e] -mt-1 -mr-1 rounded-tr-lg"></div>
                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-[#22c55e] -mb-1 -ml-1 rounded-bl-lg"></div>
                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-[#22c55e] -mb-1 -mr-1 rounded-br-lg"></div>
             </div>
             <div className="absolute bottom-28 w-full text-center px-4">
                <span className="bg-black/60 text-white/90 text-xs font-bold px-4 py-2 rounded-full backdrop-blur-md border border-white/10 tracking-wide">
                  MANTENHA A CÂMERA ESTÁVEL
                </span>
             </div>
          </div>
        )}
      </div>

      <div className="bg-[#0f1012] text-white p-6 pb-10 flex justify-between items-center relative border-t border-white/10 z-20">
        <label className="p-4 rounded-full bg-gray-800 text-white cursor-pointer hover:bg-gray-700 transition-colors active:scale-95">
          <Upload size={24} />
          <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
        </label>

        <button 
          onClick={handleCapture}
          className="w-20 h-20 rounded-full border-[5px] border-white flex items-center justify-center bg-white/10 active:bg-white/30 transition-all scale-100 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(255,255,255,0.2)]"
          disabled={!!error || isInitializing}
        >
          <div className={`w-16 h-16 bg-white rounded-full transition-all ${isInitializing ? 'scale-50 opacity-50' : 'scale-100'}`}></div>
        </button>

        <button 
          onClick={toggleCamera}
          className="p-4 rounded-full bg-gray-800 text-white hover:bg-gray-700 transition-colors active:scale-95"
          disabled={!!error || isInitializing}
        >
          <RefreshCw size={24} className={isInitializing ? 'animate-spin' : ''} />
        </button>
      </div>
      
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};