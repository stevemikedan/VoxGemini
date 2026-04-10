
import React, { useState, useRef, useEffect } from 'react';
import { 
  Play, 
  History, 
  Download, 
  FileText, 
  Volume2, 
  Clock, 
  Trash2,
  Mic2,
  Loader2,
  AlertCircle,
  HardDrive,
  RefreshCcw,
  Sparkles,
  Zap,
  ChevronDown,
  ChevronUp,
  Headphones,
  PlayCircle,
  Ear,
  FileUp,
  Timer,
  Info,
  ShieldAlert,
  Layers,
  Cpu
} from 'lucide-react';
import { VoiceOption, GenerationSettings, AudioHistoryItem, VoiceName, AudioQuality } from './types';
import { generateSpeech, extractTextFromDocument } from './services/audioService';

const VOICES: VoiceOption[] = [
  { id: 'Zephyr', label: 'Zephyr', description: 'Bright, energetic storytelling', gender: 'Female', tags: ['Youthful', 'Dynamic'] },
  { id: 'Kore', label: 'Kore', description: 'Calm, sophisticated authority', gender: 'Female', tags: ['Professional', 'Smooth'] },
  { id: 'Puck', label: 'Puck', description: 'Warm, friendly conversation', gender: 'Male', tags: ['Approachable', 'Kind'] },
  { id: 'Charon', label: 'Charon', description: 'Deep, cinematic resonance', gender: 'Male', tags: ['Powerful', 'Narrative'] },
  { id: 'Fenrir', label: 'Fenrir', description: 'Direct, technical precision', gender: 'Male', tags: ['Clear', 'Neutral'] },
];

const MOODS = [
  { id: 'natural', label: 'Natural Narrator', style: 'Podcast Narrator', emotion: 'neutral' },
  { id: 'news', label: 'Breaking News', style: 'News Anchor', emotion: 'authoritative' },
  { id: 'story', label: 'Dramatic Story', style: 'Audiobook Character', emotion: 'empathetic' },
  { id: 'tech', label: 'Technical Guide', style: 'Corporate Training', emotion: 'neutral' },
  { id: 'urgent', label: 'Urgent Alert', style: 'Announcement', emotion: 'urgent' },
  { id: 'intimate', label: 'Soft & Close', style: 'ASMR Content', emotion: 'whispery' },
];

const App: React.FC = () => {
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<VoiceName>('Zephyr');
  const [speed, setSpeed] = useState(1.0);
  const [selectedMood, setSelectedMood] = useState(MOODS[0].id);
  const [resonance, setResonance] = useState('Balanced');
  const [emphasis, setEmphasis] = useState('Standard');
  const [customDirective, setCustomDirective] = useState('');
  const [quality, setQuality] = useState<AudioQuality>('medium');
  const [showAdvanced, setShowAdvanced] = useState(false);
  
  const [isGenerating, setIsGenerating] = useState(false);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [history, setHistory] = useState<AudioHistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewingVoice, setPreviewingVoice] = useState<VoiceName | null>(null);
  
  const [hasApiKey, setHasApiKey] = useState<boolean>(true);
  const [showKeyPrompt, setShowKeyPrompt] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const checkKey = async () => {
      if (window.aistudio?.hasSelectedApiKey) {
        const selected = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(selected);
      }
    };
    checkKey();
  }, []);

  const handleOpenKeyDialog = async () => {
    if (window.aistudio?.openSelectKey) {
      await window.aistudio.openSelectKey();
      setHasApiKey(true);
      setShowKeyPrompt(false);
      setError(null);
    }
  };

  const charCount = text.length;
  // New parallel estimation: (chars / chunk_size / concurrency) * (latency + cooldown)
  const estimatedTime = Math.ceil(((charCount / 2000) / 3) * (5 + 3) / 60);

  const parseErrorMessage = (err: any): string => {
    if (typeof err === 'string') return err;
    const msg = err.message || JSON.stringify(err);
    if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('quota')) {
      setShowKeyPrompt(true);
      return "Rate limit or quota exceeded. Please ensure you have a paid Gemini API key selected with billing enabled.";
    }
    if (msg.includes('suspiciously short audio') || msg.includes('SAFETY')) {
      return "Safety Filter Alert: Some sections of your script were blocked or failed to narrate. This usually happens with sensitive content. Try rephrasing the text.";
    }
    if (msg.includes('INTERNAL')) {
      return "Engine sync error. The parallel pipeline is self-healing...";
    }
    return msg;
  };

  const playAudio = (url: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const audio = new Audio(url);
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error("Playback failed."));
      audio.play().catch(reject);
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setError(null);
    setIsReadingFile(true);
    setStatus("Reading Source...");
    setProgress(5);

    try {
      const fileType = file.type;
      const fileName = file.name.toLowerCase();

      if (fileName.endsWith('.pdf') || fileType === 'application/pdf') {
        setStatus("Binary Encoding...");
        setProgress(15);
        const reader = new FileReader();
        const base64Promise = new Promise<string>((resolve) => {
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.readAsDataURL(file);
        });
        const base64 = await base64Promise;
        
        setStatus("Starting Recursive AI Extraction...");
        const extractedText = await extractTextFromDocument(base64, 'application/pdf', (p, s) => {
          setProgress(p);
          setStatus(s);
        });
        
        setText(extractedText);
        setProgress(100);

        if (extractedText.length > 50000) {
          setError(`Deep Scan Complete: Captured ${Math.round(extractedText.length / 1000)}k characters. Optimized parallel rendering enabled.`);
        }
      } else if (fileName.endsWith('.txt') || fileName.endsWith('.md')) {
        setStatus("Streaming Text Content...");
        const reader = new FileReader();
        const textPromise = new Promise<string>((resolve) => {
          reader.onload = () => resolve(reader.result as string);
          reader.readAsText(file);
        });
        setText(await textPromise);
        setProgress(100);
      } else {
        setStatus("General Document Scan...");
        const reader = new FileReader();
        const base64Promise = new Promise<string>((resolve) => {
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.readAsDataURL(file);
        });
        const result = await extractTextFromDocument(await base64Promise, fileType, (p, s) => {
          setProgress(p);
          setStatus(s);
        });
        setText(result);
        setProgress(100);
      }
    } catch (err: any) {
      setError("Pipeline Error: " + parseErrorMessage(err));
    } finally {
      setIsReadingFile(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleSignatureAudition = async (e: React.MouseEvent, voiceId: VoiceName) => {
    e.stopPropagation();
    if (previewingVoice || isPreviewing || isGenerating) return;
    setPreviewingVoice(voiceId);
    try {
      await playAudio(await generateSpeech({
        text: `Voice check: ${voiceId}. Ready for parallel synthesis.`,
        voice: voiceId, speed: 1.0, style: 'Natural', emotion: 'neutral', resonance: 'Balanced', emphasis: 'Standard', customDirective: '', quality: 'medium'
      }));
    } catch (err: any) {
      setError(parseErrorMessage(err));
    } finally {
      setPreviewingVoice(null);
    }
  };

  const handlePerformancePreview = async () => {
    if (isPreviewing || isGenerating || !!previewingVoice) return;
    setIsPreviewing(true);
    try {
      const moodData = MOODS.find(m => m.id === selectedMood) || MOODS[0];
      const url = await generateSpeech({
        text: `Previewing ${moodData.label} styling with ${voice}. All parallel threads ready.`,
        voice, speed, style: moodData.style, emotion: moodData.emotion, resonance, emphasis, customDirective, quality: 'medium' 
      });
      await playAudio(url);
    } catch (err: any) {
      setError(parseErrorMessage(err));
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleGenerate = async () => {
    if (!text.trim()) return setError("Please input script data before synthesis.");
    setIsGenerating(true);
    setProgress(0);
    setError(null);
    try {
      const moodData = MOODS.find(m => m.id === selectedMood) || MOODS[0];
      const settings: GenerationSettings = { 
        text, voice, speed, style: moodData.style, emotion: moodData.emotion, resonance, emphasis, customDirective, quality 
      };
      const audioUrl = await generateSpeech(settings, (p, s) => {
        setProgress(p);
        if (s) setStatus(s);
      });
      setHistory(prev => [{
        id: Math.random().toString(36).substring(7),
        timestamp: Date.now(),
        text: text.slice(0, 45) + "...",
        audioUrl,
        settings
      }, ...prev]);
    } catch (err: any) {
      setError(parseErrorMessage(err));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 p-4 md:p-8 font-['Inter'] selection:bg-indigo-500/30">
      <div className="max-w-6xl mx-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-10">
          <div className="flex items-center gap-4">
            <div className="bg-indigo-600 p-3 rounded-2xl shadow-xl shadow-indigo-600/20">
              <Mic2 size={24} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white uppercase italic flex items-center gap-2">
                VoxPro Studio
              </h1>
              <div className="flex items-center gap-2 text-slate-500 text-[10px] font-bold tracking-[0.2em] uppercase">
                <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                V5.0 Parallel Multi-Core Engine
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
             <button 
              onClick={() => fileInputRef.current?.click()} 
              disabled={isReadingFile || isGenerating}
              className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 px-4 py-2 rounded-xl transition-all text-xs font-bold text-slate-400 disabled:opacity-50"
            >
              <FileUp size={14} /> 
              {isReadingFile ? 'DEEP SCANNING...' : 'IMPORT SCRIPT'}
            </button>
          </div>
          <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".txt,.md,.pdf" />
        </header>

        {showKeyPrompt && (
          <div className="mb-6 p-6 rounded-3xl border bg-amber-500/5 border-amber-500/20 text-amber-200 flex flex-col md:flex-row items-center gap-4 animate-in fade-in slide-in-from-top-4">
            <ShieldAlert size={24} className="shrink-0 text-amber-500" />
            <div className="flex-1 text-center md:text-left">
              <h3 className="text-xs font-black uppercase tracking-widest mb-1">Quota Limit Detected</h3>
              <p className="text-[11px] opacity-70 leading-relaxed">
                Advanced models like 2.5-Flash-TTS require a paid API key for high-volume parallel synthesis. 
                Please select a key from a project with billing enabled.
              </p>
            </div>
            <div className="flex gap-2">
              <button 
                onClick={handleOpenKeyDialog}
                className="bg-amber-500 hover:bg-amber-400 text-black px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
              >
                Select API Key
              </button>
              <a 
                href="https://ai.google.dev/gemini-api/docs/billing" 
                target="_blank" 
                rel="noreferrer"
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
              >
                Billing Info
              </a>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 rounded-2xl border bg-indigo-500/5 border-indigo-500/20 text-indigo-200 flex items-start gap-3 animate-in fade-in zoom-in-95">
            <Info size={18} className="mt-0.5 shrink-0 text-indigo-400" />
            <div className="flex-1">
              <p className="text-[11px] font-medium leading-relaxed">{error}</p>
            </div>
            <button onClick={() => setError(null)}><Trash2 size={14} className="opacity-50 hover:opacity-100" /></button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-6">
            <div className="space-y-3">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                <Ear size={14} className="text-indigo-400" /> Talent Selection
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {VOICES.map((v) => (
                  <div
                    key={v.id}
                    onClick={() => setVoice(v.id)}
                    className={`relative p-3 rounded-2xl border transition-all text-left flex flex-col items-center gap-2 cursor-pointer ${
                      voice === v.id ? 'bg-indigo-600 border-indigo-500 shadow-lg' : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="relative">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center font-black text-sm ${voice === v.id ? 'bg-white/20' : 'bg-slate-800'}`}>
                        {v.label.charAt(0)}
                      </div>
                      <button 
                        onClick={(e) => handleSignatureAudition(e, v.id)}
                        disabled={!!previewingVoice || isPreviewing || isGenerating}
                        className={`absolute -bottom-1 -right-1 p-1.5 rounded-full shadow-lg transition-all ${
                          previewingVoice === v.id ? 'bg-white text-indigo-600 animate-pulse' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                        }`}
                      >
                        {previewingVoice === v.id ? <Loader2 size={10} className="animate-spin" /> : <PlayCircle size={10} />}
                      </button>
                    </div>
                    <span className={`text-[10px] font-black uppercase tracking-widest ${voice === v.id ? 'text-white' : 'text-slate-400'}`}>
                      {v.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-900/40 rounded-3xl border border-slate-800 overflow-hidden shadow-2xl relative group">
              <textarea 
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste content or import massive files for parallel processing..."
                className="w-full h-80 bg-transparent p-6 outline-none resize-none text-base leading-relaxed text-slate-200 placeholder:text-slate-800 font-serif"
              />
              <div className="absolute bottom-4 left-4 flex gap-4 text-[9px] font-bold uppercase tracking-widest">
                <span className="text-slate-700">{charCount.toLocaleString()} Characters Found</span>
                {charCount > 10000 && (
                  <span className="text-emerald-500 flex items-center gap-1">
                    <Timer size={10} /> EST. {estimatedTime} MIN (PARALLEL)
                  </span>
                )}
              </div>
            </div>

            <div className="bg-slate-900/50 p-6 rounded-3xl border border-slate-800 space-y-6 shadow-xl relative overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-3">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                    <Sparkles size={14} className="text-indigo-400" /> Style Mapping
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {MOODS.map(m => (
                      <button key={m.id} onClick={() => setSelectedMood(m.id)} className={`px-3 py-2.5 rounded-xl border text-[11px] font-bold text-left transition-all ${selectedMood === m.id ? 'bg-indigo-600/10 border-indigo-500 text-white' : 'bg-slate-800/50 border-slate-800 text-slate-500 hover:border-slate-700'}`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      <label className="flex items-center gap-2"><Zap size={14} className="text-yellow-500" /> Cadence</label>
                      <span className="text-indigo-400">{speed}x</span>
                    </div>
                    <input type="range" min="0.5" max="1.5" step="0.1" value={speed} onChange={(e) => setSpeed(parseFloat(e.target.value))} className="w-full h-1 bg-slate-800 rounded-lg appearance-none accent-indigo-500 cursor-pointer" />
                  </div>
                  <div className="space-y-3">
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2"><HardDrive size={14} /> Master Rate</label>
                    <div className="flex gap-2">
                      {['low', 'medium', 'high'].map((q) => (
                        <button key={q} onClick={() => setQuality(q as AudioQuality)} className={`flex-1 py-1.5 rounded-lg border text-[10px] font-black uppercase transition-all ${quality === q ? 'bg-slate-700 border-slate-600 text-white' : 'bg-transparent border-slate-800 text-slate-600'}`}>{q}</button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/50 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <button onClick={() => setShowAdvanced(!showAdvanced)} className="flex items-center gap-2 text-[10px] font-black text-slate-500 uppercase tracking-widest hover:text-indigo-400 transition-colors">
                    {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Logic Calibration
                  </button>
                  <button onClick={handlePerformancePreview} disabled={isPreviewing || isGenerating || !!previewingVoice || isReadingFile} className={`flex items-center gap-2 px-4 py-2 rounded-xl border transition-all text-[10px] font-black uppercase tracking-widest ${isPreviewing ? 'bg-indigo-600 text-white animate-pulse' : 'text-indigo-400 border-indigo-500/30 hover:border-indigo-500'}`}>
                    {isPreviewing ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                    {isPreviewing ? 'CALIBRATING...' : 'SAMPLE PROFILE'}
                  </button>
                </div>
                {showAdvanced && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 animate-in slide-in-from-top-2">
                    <div className="space-y-3">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Resonance Map</label>
                      <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
                        {['Deep', 'Balanced', 'Bright'].map(r => (
                          <button key={r} onClick={() => setResonance(r)} className={`flex-1 py-1.5 text-[9px] font-black rounded-lg ${resonance === r ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-600 hover:text-slate-400'}`}>{r}</button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-3">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Macro Directives</label>
                      <input type="text" value={customDirective} onChange={(e) => setCustomDirective(e.target.value)} placeholder="e.g. dramatic pauses, slow reading..." className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-xs text-slate-300 outline-none focus:border-indigo-500" />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {(isGenerating || isReadingFile) && (
                <div className="bg-indigo-600/10 p-4 rounded-3xl border border-indigo-500/20">
                  <div className="flex justify-between items-center mb-2 px-1">
                    <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest animate-pulse flex items-center gap-2">
                      <Cpu size={12} className="text-indigo-500" /> {status}
                    </span>
                    <span className="text-[10px] font-mono font-black text-indigo-500">{progress}%</span>
                  </div>
                  <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-500 transition-all duration-500 shadow-[0_0_15px_rgba(99,102,241,0.7)]" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}
              <button 
                onClick={handleGenerate} 
                disabled={isGenerating || isPreviewing || !!previewingVoice || isReadingFile || !text.trim()} 
                className="w-full group bg-indigo-600 hover:bg-indigo-500 py-6 rounded-[2rem] font-black text-white uppercase tracking-[0.25em] shadow-2xl shadow-indigo-600/40 transition-all active:scale-[0.98] disabled:opacity-20 flex items-center justify-center gap-3 text-sm"
              >
                {isGenerating ? <Loader2 className="animate-spin" size={18} /> : <Headphones size={18} className="group-hover:scale-110 transition-transform" />}
                {isGenerating ? 'Parallel Pipeline Active...' : 'Generate Master Track'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-slate-900/50 p-6 rounded-3xl border border-slate-800 shadow-2xl h-full flex flex-col min-h-[500px]">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                  <History size={16} /> Asset Library
                </div>
                <span className="text-[9px] bg-slate-800 px-2 py-1 rounded-lg text-slate-500 font-bold">{history.length}</span>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto pr-1 custom-scrollbar">
                {history.map((item) => (
                  <div key={item.id} className="bg-slate-900/80 border border-slate-800 p-4 rounded-2xl group hover:border-slate-700 transition-colors">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-black text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded">{item.settings.voice}</span>
                        <span className="text-[9px] font-mono text-slate-600">{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      <button onClick={() => setHistory(h => h.filter(x => x.id !== item.id))} className="text-slate-700 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <p className="text-[11px] font-bold text-slate-300 line-clamp-1 mb-3">{item.text}</p>
                    <div className="flex items-center gap-2">
                      <audio controls className="h-6 flex-1 custom-audio">
                        <source src={item.audioUrl} type="audio/wav" />
                      </audio>
                      <a href={item.audioUrl} download={`vox-${item.id}.wav`} className="p-2 bg-slate-800 rounded-xl hover:bg-indigo-600 transition-colors shadow-lg shadow-black/20">
                        <Download size={12} className="text-white" />
                      </a>
                    </div>
                  </div>
                ))}
                {history.length === 0 && (
                  <div className="text-center py-20 opacity-10">
                    <Clock size={48} className="mx-auto mb-2" />
                    <p className="text-[10px] uppercase font-black tracking-widest">Library Empty</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .custom-audio::-webkit-media-controls-panel { background-color: #0f172a; border-radius: 8px; }
        .custom-audio::-webkit-media-controls-play-button { filter: invert(1); scale: 0.7; }
        .custom-audio::-webkit-media-controls-timeline { filter: hue-rotate(240deg); }
        .custom-audio::-webkit-media-controls-current-time-display, .custom-audio::-webkit-media-controls-time-remaining-display { font-size: 8px; color: #6366f1; font-weight: bold; }
        .custom-scrollbar::-webkit-scrollbar { width: 3px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 10px; }
      `}</style>
    </div>
  );
};

export default App;
