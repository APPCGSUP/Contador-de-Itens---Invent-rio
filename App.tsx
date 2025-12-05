import React, { useState, useEffect, useRef } from 'react';
import { Camera, Package, BarChart3, ChevronRight, Plus, Calendar, Trash2, Search, CheckCircle, AlertTriangle, Zap, Target, ArrowRight, MousePointer2, Edit3, Settings, Grid, List, History, HelpCircle, ThumbsUp, ThumbsDown, FolderOpen, SlidersHorizontal, TrendingUp, Activity, PieChart, Layers, ScanLine } from 'lucide-react';
import { analyzeImageForCount } from './services/geminiService';
import { CameraCapture } from './components/CameraCapture';
import { InventoryItem, AppView, AnalysisResult, DetectedObject } from './types';

// Simple ID generator
const generateId = () => Date.now().toString(36) + Math.random().toString(36).substr(2);

const INITIAL_DATA: InventoryItem[] = [];

export default function App() {
  const [view, setView] = useState<AppView>(AppView.DASHBOARD);
  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('inventory_data');
      return saved ? JSON.parse(saved) : INITIAL_DATA;
    } catch (e) {
      return INITIAL_DATA;
    }
  });
  
  // Analysis State
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [selectionPoint, setSelectionPoint] = useState<{x: number, y: number} | null>(null);
  const [referencePreview, setReferencePreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  
  // Editable State (Objects with Boxes)
  const [detectedItems, setDetectedItems] = useState<Array<DetectedObject>>([]);
  
  const [currentItem, setCurrentItem] = useState<Partial<InventoryItem>>({});
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  
  const selectionImageRef = useRef<HTMLImageElement>(null);
  const analysisImageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    localStorage.setItem('inventory_data', JSON.stringify(inventory));
  }, [inventory]);

  useEffect(() => {
    if (view === AppView.ANALYSIS) {
      setCurrentItem(prev => ({
        ...prev,
        count: detectedItems.length
      }));
    }
  }, [detectedItems, view]);

  const handleCapture = (image: string) => {
    setCapturedImage(image);
    setSelectionPoint(null);
    setReferencePreview(null);
    setDetectedItems([]);
    setView(AppView.POINT_SELECTION);
  };

  // Selection Logic
  const handleSelectionImageClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const xPercent = (x / rect.width);
    const yPercent = (y / rect.height);
    
    const point = { x: xPercent, y: yPercent };
    setSelectionPoint(point);

    if (capturedImage) {
        const crop = await createReferenceCrop(capturedImage, point);
        setReferencePreview(crop);
    }
  };

  // Manual Add/Remove items logic
  const handleAnalysisImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const clickX = x / rect.width;
    const clickY = y / rect.height;
    
    // Check if we clicked inside an existing box or near a point
    const HIT_TOLERANCE = 0.05; // 5% of screen
    
    const existingIndex = detectedItems.findIndex(item => {
      if (item.box_2d) {
        // [ymin, xmin, ymax, xmax]
        const [ymin, xmin, ymax, xmax] = item.box_2d;
        // Basic point-in-rect check with slight padding
        return clickX >= xmin && clickX <= xmax && clickY >= ymin && clickY <= ymax;
      } else if (item.point) {
        const dist = Math.sqrt(Math.pow(item.point.x - clickX, 2) + Math.pow(item.point.y - clickY, 2));
        return dist < HIT_TOLERANCE;
      }
      return false;
    });

    if (existingIndex !== -1) {
      // Remove item
      const newItems = [...detectedItems];
      newItems.splice(existingIndex, 1);
      setDetectedItems(newItems);
    } else {
      // Add new item manually (Create a default small box around the click)
      const boxSize = 0.12; // Default box size 12% width/height
      const half = boxSize / 2;
      const ymin = Math.max(0, clickY - half);
      const xmin = Math.max(0, clickX - half);
      const ymax = Math.min(1, clickY + half);
      const xmax = Math.min(1, clickX + half);

      setDetectedItems([...detectedItems, { 
        box_2d: [ymin, xmin, ymax, xmax],
        point: { x: clickX, y: clickY } // Store center as well
      }]);
    }
  };

  const processAnalysis = async () => {
    if (!capturedImage) return;
    
    setView(AppView.ANALYSIS);
    setIsAnalyzing(true);
    setDetectedItems([]);
    
    try {
      let cropToSend = referencePreview;
      if (!cropToSend && selectionPoint) {
         cropToSend = await createReferenceCrop(capturedImage, selectionPoint);
      }

      const result = await analyzeImageForCount(capturedImage, cropToSend || undefined);
      setAnalysisResult(result);
      
      if (result.detected_items && result.detected_items.length > 0) {
        const mappedItems: DetectedObject[] = result.detected_items.map(i => ({
          box_2d: i.box_2d,
          // Calculate center point from box for fallback
          point: { 
             x: i.box_2d[1] + (i.box_2d[3] - i.box_2d[1]) / 2, 
             y: i.box_2d[0] + (i.box_2d[2] - i.box_2d[0]) / 2 
          }
        }));
        setDetectedItems(mappedItems);
      } else {
        setDetectedItems([]);
        if (result.count > 0) alert(`Detectados ${result.count} itens, mas a IA não retornou posições exatas. Toque na tela para marcar.`);
      }

      setCurrentItem({
        imageBase64: capturedImage,
        count: result.detected_items?.length || result.count,
        name: result.item_name,
        category: result.category_suggestion,
        confidence: result.confidence_level,
        notes: result.description
      });
    } catch (error: any) {
      console.error(error);
      const message = error.message || "Erro ao analisar imagem.";
      alert(message);
      setView(AppView.DASHBOARD);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const createReferenceCrop = (base64Image: string, point: {x: number, y: number}): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject("Canvas error");

        const cropSize = 200; 
        canvas.width = cropSize;
        canvas.height = cropSize;

        const centerX = point.x * img.width;
        const centerY = point.y * img.height;
        
        const srcX = Math.max(0, centerX - cropSize / 2);
        const srcY = Math.max(0, centerY - cropSize / 2);

        ctx.drawImage(img, srcX, srcY, cropSize, cropSize, 0, 0, cropSize, cropSize);
        resolve(canvas.toDataURL('image/jpeg', 0.95));
      };
      img.onerror = reject;
      img.src = base64Image;
    });
  };

  const saveItem = () => {
    if (capturedImage) {
      const newItem: InventoryItem = {
        id: generateId(),
        name: currentItem.name || `Lote #${inventory.length + 101}`,
        count: detectedItems.length,
        category: currentItem.category || 'Geral',
        imageBase64: capturedImage,
        timestamp: Date.now(),
        notes: currentItem.notes,
        confidence: currentItem.confidence,
        detections: detectedItems
      };
      setInventory([newItem, ...inventory]);
      setView(AppView.DASHBOARD);
      setCapturedImage(null);
      setAnalysisResult(null);
      setDetectedItems([]);
      setReferencePreview(null);
      setCurrentItem({});
    }
  };

  const deleteItem = (id: string) => {
    if(confirm("Tem certeza que deseja excluir este registro?")) {
      setInventory(inventory.filter(i => i.id !== id));
      if (view === AppView.DETAILS) setView(AppView.DASHBOARD);
    }
  };

  // Helper to render detection boxes
  const renderDetectionOverlays = (items: DetectedObject[]) => {
    return items.map((item, idx) => {
      let style: React.CSSProperties = {};
      
      if (item.box_2d) {
        // [ymin, xmin, ymax, xmax]
        const [ymin, xmin, ymax, xmax] = item.box_2d;
        style = {
          top: `${ymin * 100}%`,
          left: `${xmin * 100}%`,
          width: `${(xmax - xmin) * 100}%`,
          height: `${(ymax - ymin) * 100}%`,
        };
        
        return (
          <div key={idx} className="absolute pointer-events-none animate-in fade-in zoom-in duration-300" style={style}>
            {/* The Green Badge in the Center */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-green-500 flex items-center justify-center shadow-lg border-2 border-white z-10 transform hover:scale-125 transition-transform">
               <span className="text-white font-bold text-xs">{idx + 1}</span>
            </div>
          </div>
        );
      } else if (item.point) {
        // Fallback for old data or point-only
        return (
          <div 
            key={idx}
            className="absolute w-8 h-8 -ml-4 -mt-4 bg-green-500 rounded-full flex items-center justify-center shadow-lg border-2 border-white pointer-events-none"
            style={{ top: `${item.point.y * 100}%`, left: `${item.point.x * 100}%` }}
          >
             <span className="text-white font-bold text-xs">{idx + 1}</span>
          </div>
        );
      }
      return null;
    });
  };

  // --- DASHBOARD ---
  const renderDashboard = () => {
    const totalItems = inventory.reduce((acc, i) => acc + i.count, 0);
    const totalScans = inventory.length;
    const avgPerScan = totalScans > 0 ? Math.round(totalItems / totalScans) : 0;
    
    const categoryStats: Record<string, number> = {};
    inventory.forEach(item => {
      const cat = item.category || 'Outros';
      categoryStats[cat] = (categoryStats[cat] || 0) + item.count;
    });

    const sortedCategories = Object.entries(categoryStats).sort(([, a], [, b]) => b - a).slice(0, 4);
    const maxCatCount = sortedCategories.length > 0 ? sortedCategories[0][1] : 1;

    return (
      <div className="min-h-screen bg-[#0f1012] text-white flex flex-col font-sans">
        <header className="pt-safe-top px-6 py-6 border-b border-white/5 bg-[#1a1b1e]">
          <div className="flex justify-between items-center mb-1">
            <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
              <Layers className="text-[#22c55e]" size={24} />
              INVENTÁRIO<span className="text-[#22c55e]">.AI</span>
            </h1>
            <div className="w-8 h-8 rounded-full bg-gray-800 flex items-center justify-center border border-gray-700">
               <Settings size={16} className="text-gray-400" />
            </div>
          </div>
          <p className="text-xs text-gray-400 uppercase tracking-widest font-semibold">Dashboard de Controle</p>
        </header>

        <main className="flex-1 overflow-y-auto pb-32">
          <div className="grid grid-cols-3 gap-3 p-4">
             <div className="bg-[#1a1b1e] p-3 rounded-xl border border-white/5 shadow-lg">
                <div className="text-gray-500 text-[10px] uppercase font-bold mb-1 flex items-center gap-1"><Package size={10} /> Total Ativos</div>
                <div className="text-2xl font-black text-white">{totalItems.toLocaleString()}</div>
             </div>
             <div className="bg-[#1a1b1e] p-3 rounded-xl border border-white/5 shadow-lg">
                <div className="text-gray-500 text-[10px] uppercase font-bold mb-1 flex items-center gap-1"><Activity size={10} /> Auditorias</div>
                <div className="text-2xl font-black text-white">{totalScans}</div>
             </div>
             <div className="bg-[#1a1b1e] p-3 rounded-xl border border-white/5 shadow-lg">
                <div className="text-gray-500 text-[10px] uppercase font-bold mb-1 flex items-center gap-1"><TrendingUp size={10} /> Média/Scan</div>
                <div className="text-2xl font-black text-[#22c55e]">{avgPerScan}</div>
             </div>
          </div>

          {inventory.length > 0 && (
            <div className="px-4 mb-6">
               <div className="bg-[#1a1b1e] rounded-2xl p-5 border border-white/5">
                  <h3 className="text-sm font-bold text-gray-300 mb-4 flex items-center gap-2">
                     <PieChart size={16} className="text-[#22c55e]" /> Distribuição por Material
                  </h3>
                  <div className="space-y-4">
                     {sortedCategories.map(([cat, count], idx) => {
                        const percent = Math.round((count / totalItems) * 100);
                        const barWidth = (count / maxCatCount) * 100;
                        return (
                           <div key={idx}>
                              <div className="flex justify-between text-xs mb-1">
                                 <span className="text-white font-medium">{cat}</span>
                                 <span className="text-gray-400">{count} un. ({percent}%)</span>
                              </div>
                              <div className="h-2 w-full bg-gray-800 rounded-full overflow-hidden">
                                 <div className="h-full bg-gradient-to-r from-[#22c55e] to-[#16a34a] rounded-full" style={{ width: `${barWidth}%` }}></div>
                              </div>
                           </div>
                        )
                     })}
                  </div>
               </div>
            </div>
          )}

          <div className="px-4">
             <div className="flex justify-between items-end mb-4">
                <h3 className="text-sm font-bold text-white tracking-wide">REGISTROS RECENTES</h3>
                <button className="text-[10px] text-[#22c55e] font-bold uppercase border border-[#22c55e]/30 px-2 py-1 rounded bg-[#22c55e]/10">Ver Relatório Completo</button>
             </div>

             <div className="space-y-3">
                {inventory.length === 0 ? (
                   <div className="text-center py-12 border-2 border-dashed border-gray-800 rounded-2xl">
                      <Package size={40} className="mx-auto text-gray-700 mb-2" />
                      <p className="text-gray-500 text-sm">Nenhum inventário realizado.</p>
                      <button onClick={() => setView(AppView.CAMERA)} className="mt-4 text-[#22c55e] text-sm font-bold">Iniciar Contagem</button>
                   </div>
                ) : (
                   inventory.map((item) => (
                      <div 
                        key={item.id}
                        onClick={() => { setSelectedItemId(item.id); setView(AppView.DETAILS); }}
                        className="bg-[#1a1b1e] p-3 rounded-xl border border-white/5 flex items-center gap-4 active:scale-[0.98] transition-transform"
                      >
                         <div className="w-16 h-16 bg-black rounded-lg overflow-hidden shrink-0 relative border border-gray-800">
                            <img src={item.imageBase64} alt="" className="w-full h-full object-cover opacity-80" />
                            <div className="absolute inset-0 flex items-center justify-center">
                               <div className="bg-black/60 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-sm border border-white/10">
                                  <span className="text-[#22c55e] text-[10px] font-bold">{item.count}</span>
                               </div>
                            </div>
                         </div>
                         <div className="flex-1 min-w-0">
                            <h4 className="text-white font-bold text-sm truncate">{item.name}</h4>
                            <div className="flex items-center gap-2 mt-1">
                               <span className="bg-gray-800 text-gray-400 text-[10px] px-1.5 py-0.5 rounded">{item.category}</span>
                               <span className="text-gray-600 text-[10px]">•</span>
                               <span className="text-gray-500 text-[10px]">{new Date(item.timestamp).toLocaleDateString()}</span>
                            </div>
                         </div>
                         <ChevronRight size={18} className="text-gray-600" />
                      </div>
                   ))
                )}
             </div>
          </div>
        </main>

        <div className="fixed bottom-8 left-0 w-full flex justify-center pointer-events-none z-30">
           <button 
             onClick={() => setView(AppView.CAMERA)}
             className="w-16 h-16 bg-[#22c55e] rounded-full shadow-[0_0_30px_rgba(34,197,94,0.3)] flex items-center justify-center pointer-events-auto hover:bg-[#16a34a] hover:scale-110 active:scale-95 transition-all border-4 border-[#0f1012]"
           >
              <Camera size={28} className="text-black" strokeWidth={2.5} />
           </button>
        </div>
        
        <div className="fixed bottom-0 w-full h-20 bg-[#1a1b1e] border-t border-white/5 flex items-center justify-between px-8 pb-4 text-gray-500 z-20">
            <div className="flex flex-col items-center gap-1 text-[#22c55e]"><BarChart3 size={20} /><span className="text-[9px] font-bold">Dash</span></div>
            <div className="flex flex-col items-center gap-1"><FolderOpen size={20} /><span className="text-[9px] font-bold">Projetos</span></div>
            <div className="w-10"></div> 
            <div className="flex flex-col items-center gap-1"><History size={20} /><span className="text-[9px] font-bold">Histórico</span></div>
            <div className="flex flex-col items-center gap-1"><Settings size={20} /><span className="text-[9px] font-bold">Ajustes</span></div>
        </div>
      </div>
    );
  };

  const renderSelectionScreen = () => {
    return (
      <div className="fixed inset-0 bg-black flex flex-col z-50">
        <div className="absolute top-0 w-full p-6 z-20 flex justify-between items-start pt-safe-top">
           <button onClick={() => setView(AppView.DASHBOARD)} className="text-white/70"><XIcon /></button>
           <h2 className="text-white font-bold text-lg">DEFINIR MODELO</h2>
           <div className="w-6"></div>
        </div>

        <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#1a1b1e]">
          {capturedImage && (
            <div 
              className="relative w-full h-full flex items-center justify-center cursor-crosshair"
              onClick={handleSelectionImageClick}
            >
              <img src={capturedImage} ref={selectionImageRef} alt="Selection" className="max-w-full max-h-full object-contain pointer-events-none select-none" />
              {!selectionPoint && <div className="absolute inset-0 bg-black/40 pointer-events-none" />}
              
              {/* VISUAL UPDATE: Scanner Box "Format Indicator" instead of just a dot */}
              {selectionPoint && (
                <div 
                  className="absolute z-20 w-32 h-32 border-2 border-[#22c55e] shadow-[0_0_0_9999px_rgba(0,0,0,0.7)] transform -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none"
                  style={{ left: `${selectionPoint.x * 100}%`, top: `${selectionPoint.y * 100}%` }}
                >
                  {/* Corner Markers for "Format" look */}
                  <div className="absolute top-0 left-0 w-3 h-3 border-t-4 border-l-4 border-[#22c55e] -mt-0.5 -ml-0.5"></div>
                  <div className="absolute top-0 right-0 w-3 h-3 border-t-4 border-r-4 border-[#22c55e] -mt-0.5 -mr-0.5"></div>
                  <div className="absolute bottom-0 left-0 w-3 h-3 border-b-4 border-l-4 border-[#22c55e] -mb-0.5 -ml-0.5"></div>
                  <div className="absolute bottom-0 right-0 w-3 h-3 border-b-4 border-r-4 border-[#22c55e] -mb-0.5 -mr-0.5"></div>
                  
                  {/* Central Crosshair */}
                  <div className="w-4 h-4 relative opacity-50">
                    <div className="absolute top-1/2 left-0 w-full h-0.5 bg-[#22c55e]"></div>
                    <div className="absolute left-1/2 top-0 h-full w-0.5 bg-[#22c55e]"></div>
                  </div>
                  
                  {/* Label */}
                  <div className="absolute -bottom-8 bg-[#22c55e] text-black text-[10px] font-bold px-2 py-1 rounded">
                    FORMATO MODELO
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="absolute bottom-32 text-center w-full px-6 pointer-events-none z-30">
            {referencePreview ? (
                <div className="bg-[#1a1b1e] p-3 rounded-xl border border-[#22c55e]/50 inline-flex items-center gap-4 shadow-2xl">
                    <div className="w-16 h-16 rounded-lg overflow-hidden border border-white/10 relative">
                        <img src={referencePreview} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 border-2 border-[#22c55e]/50"></div>
                    </div>
                    <div className="text-left">
                        <p className="text-[#22c55e] font-bold text-xs uppercase mb-1">Padrão Definido</p>
                        <p className="text-white text-sm font-medium">Contando apenas itens iguais a este</p>
                    </div>
                </div>
            ) : (
                <div className="bg-black/60 backdrop-blur-md p-4 rounded-xl border border-white/10 inline-block">
                  <p className="text-[#22c55e] font-bold text-lg mb-1 flex items-center justify-center gap-2"><Target size={20} /> SELECIONE O MATERIAL</p>
                  <p className="text-white/80 text-sm">Toque no item para definir o formato a ser contado.</p>
                </div>
            )}
          </div>
        </div>

        <div className="bg-[#0f1012] p-6 pb-10 flex justify-center items-center border-t border-white/10">
           <button 
             onClick={processAnalysis}
             disabled={!selectionPoint}
             className={`w-full max-w-sm py-4 rounded-xl font-bold text-lg transition-all flex items-center justify-center gap-2 ${selectionPoint ? 'bg-[#22c55e] text-black shadow-[0_0_20px_rgba(34,197,94,0.4)] hover:bg-[#16a34a]' : 'bg-gray-800 text-gray-500 cursor-not-allowed'}`}
           >
             {selectionPoint ? (<>SCANEAR AGORA <ScanLine size={20}/></>) : 'Aguardando Seleção...'}
           </button>
        </div>
      </div>
    );
  };

  const renderAnalysis = () => {
    return (
      <div className="fixed inset-0 bg-[#1a1b1e] flex flex-col z-50">
        <div className="pt-safe-top px-4 py-4 flex justify-between items-center z-20 bg-gradient-to-b from-black/80 to-transparent">
          <button 
            onClick={() => { if(confirm("Descartar contagem?")) setView(AppView.DASHBOARD); }}
            className="p-2 text-white/70 hover:text-white bg-black/20 rounded-full backdrop-blur-sm"
          >
            <XIcon />
          </button>
          
          <div className="bg-black/40 backdrop-blur-md px-4 py-1 rounded-full border border-white/10">
             <div className="text-[#22c55e] font-bold text-sm tracking-wider flex items-center gap-2">
               <Zap size={12} fill="currentColor" /> IA SCANNER
             </div>
          </div>
          <div className="flex gap-2"><button className="p-2 text-white/70 rounded-full bg-black/20 backdrop-blur-sm hover:bg-white/10"><Settings size={20} /></button></div>
        </div>

        <div className="flex-1 relative overflow-hidden flex items-center justify-center bg-black">
          {capturedImage && (
            <div 
              className="relative w-full h-full flex items-center justify-center"
              onClick={!isAnalyzing ? handleAnalysisImageClick : undefined}
            >
              <img src={capturedImage} alt="Working" ref={analysisImageRef} className="max-w-full max-h-full object-contain pointer-events-none select-none" />
              <div className="absolute inset-0 cursor-crosshair z-10" />

              {isAnalyzing && (
                <div className="absolute inset-0 z-30 pointer-events-none">
                   {/* SCANNER LINE ANIMATION */}
                   <div className="absolute top-0 left-0 w-full h-1 bg-[#22c55e] shadow-[0_0_20px_rgba(34,197,94,1)] animate-[scan_2s_ease-in-out_infinite]"></div>
                   
                   <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex flex-col items-center justify-center">
                     <div className="relative">
                        <div className="w-24 h-24 border-4 border-[#22c55e]/20 rounded-full"></div>
                        <div className="w-24 h-24 border-4 border-[#22c55e] border-t-transparent rounded-full animate-spin absolute inset-0 shadow-[0_0_30px_rgba(34,197,94,0.2)]"></div>
                     </div>
                     <p className="text-[#22c55e] font-bold mt-6 text-xl tracking-widest animate-pulse">ESCANEANDO</p>
                     <p className="text-gray-400 text-xs mt-2 uppercase tracking-wide">Buscando padrão selecionado...</p>
                   </div>
                </div>
              )}

              {/* RENDER DETECTED BOXES */}
              {!isAnalyzing && renderDetectionOverlays(detectedItems)}
            </div>
          )}
        </div>

        {!isAnalyzing && (
          <div className="bg-[#0f1012] p-6 pb-8 border-t border-white/10 z-20">
             <div className="flex items-center justify-between mb-4 px-1">
                <span className="text-gray-400 text-xs font-bold uppercase tracking-wider">Confiança da IA:</span>
                <span className="text-[#22c55e] text-xs font-bold flex items-center gap-1"><CheckCircle size={12} /> Alta</span>
             </div>
             <div className="flex items-center justify-between gap-4">
                <button onClick={() => setView(AppView.DASHBOARD)} className="p-4 bg-gray-800 rounded-2xl text-red-400 hover:bg-gray-700 hover:text-red-300 transition-colors"><ThumbsDown size={24} /></button>
                <button onClick={saveItem} className="flex-1 bg-[#22c55e] h-16 rounded-2xl flex items-center justify-between px-6 hover:bg-[#16a34a] transition-all group active:scale-[0.98]">
                   <div className="flex flex-col items-start">
                      <span className="text-black/60 text-[10px] font-bold uppercase tracking-wider">Resultado</span>
                      <span className="text-black font-black text-lg group-hover:text-black/80 transition-colors">SALVAR</span>
                   </div>
                   <div className="bg-black/20 px-4 py-2 rounded-xl backdrop-blur-sm border border-black/5">
                      <span className="text-black font-black text-2xl">{detectedItems.length}</span>
                   </div>
                </button>
             </div>
          </div>
        )}
      </div>
    );
  };
  
  // Add animation keyframes for scanner
  useEffect(() => {
    const style = document.createElement('style');
    style.innerHTML = `
      @keyframes scan {
        0% { top: 0%; opacity: 0; }
        10% { opacity: 1; }
        90% { opacity: 1; }
        100% { top: 100%; opacity: 0; }
      }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  return (
    <div className="font-sans text-white bg-[#0f1012] min-h-screen">
      {view === AppView.DASHBOARD && renderDashboard()}
      {view === AppView.CAMERA && <CameraCapture onCapture={handleCapture} onClose={() => setView(AppView.DASHBOARD)} />}
      {view === AppView.POINT_SELECTION && renderSelectionScreen()}
      {view === AppView.ANALYSIS && renderAnalysis()}
      
      {view === AppView.DETAILS && (
         <div className="min-h-screen bg-[#0f1012] flex flex-col">
            <header className="px-6 py-6 flex items-center justify-between border-b border-white/5 bg-[#1a1b1e]">
               <button onClick={() => setView(AppView.DASHBOARD)} className="p-2 -ml-2 hover:bg-white/5 rounded-full"><ChevronRight className="rotate-180" /></button>
               <h1 className="font-bold tracking-wide text-sm uppercase text-gray-400">Detalhes do Ativo</h1>
               <button onClick={() => selectedItemId && deleteItem(selectedItemId)} className="text-red-500 p-2 hover:bg-red-500/10 rounded-full"><Trash2 size={20}/></button>
            </header>
            
            <div className="flex-1 p-6 overflow-y-auto">
               {inventory.find(i => i.id === selectedItemId) && (
                  <div className="space-y-6">
                    <div className="relative w-full aspect-square bg-black rounded-2xl overflow-hidden border border-white/10 shadow-2xl">
                       <img src={inventory.find(i => i.id === selectedItemId)!.imageBase64} className="w-full h-full object-contain opacity-90" />
                       {/* Render Boxes on Detail View */}
                       {renderDetectionOverlays(inventory.find(i => i.id === selectedItemId)!.detections || [])}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                       <div className="bg-[#1a1b1e] p-4 rounded-2xl border border-white/5">
                          <label className="text-gray-500 text-[10px] font-bold uppercase mb-1 block">Contagem Total</label>
                          <div className="text-[#22c55e] font-black text-4xl">{inventory.find(i => i.id === selectedItemId)!.count}</div>
                       </div>
                       <div className="bg-[#1a1b1e] p-4 rounded-2xl border border-white/5">
                           <label className="text-gray-500 text-[10px] font-bold uppercase mb-1 block">Categoria</label>
                           <div className="text-white font-bold text-lg truncate">{inventory.find(i => i.id === selectedItemId)!.category}</div>
                       </div>
                    </div>

                    <div className="bg-[#1a1b1e] p-5 rounded-2xl border border-white/5 space-y-4">
                       <div><label className="text-gray-500 text-[10px] font-bold uppercase mb-1 block">Identificador</label><div className="text-white font-mono text-sm">{inventory.find(i => i.id === selectedItemId)!.name}</div></div>
                       <div><label className="text-gray-500 text-[10px] font-bold uppercase mb-1 block">Data</label><div className="text-white font-mono text-sm">{new Date(inventory.find(i => i.id === selectedItemId)!.timestamp).toLocaleString()}</div></div>
                       <div><label className="text-gray-500 text-[10px] font-bold uppercase mb-1 block">Notas</label><div className="text-gray-300 text-sm leading-relaxed border-l-2 border-[#22c55e] pl-3 py-1 bg-white/5 rounded-r-lg">{inventory.find(i => i.id === selectedItemId)!.notes || "Nenhuma observação."}</div></div>
                    </div>
                  </div>
               )}
            </div>
         </div>
      )}
    </div>
  );
}

function XIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
  );
}