
import { GoogleGenAI, Modality } from "@google/genai";
import { GenerationSettings, AudioQuality } from "../types";

const QUALITY_MAP: Record<AudioQuality, number> = {
  high: 24000,
  medium: 16000,
  low: 12000,
};

const MAX_RETRIES = 10; // Increased retries for better stability
const RETRY_DELAY_BASE = 8000;
const BATCH_COOLDOWN = 6000; // Increased cooldown to avoid rate limits
const CONCURRENCY_LIMIT = 2; 

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function callWithRetry(fn: () => Promise<any>, retries = MAX_RETRIES): Promise<any> {
  try {
    return await fn();
  } catch (error: any) {
    const message = (error.message || "").toUpperCase();
    const status = error.status || "";
    const code = error.code || 0;
    
    const isRateLimit = message.includes('429') || message.includes('RESOURCE_EXHAUSTED') || message.includes('QUOTA') || status === 'RESOURCE_EXHAUSTED' || code === 429;
    const isInternal = message.includes('INTERNAL') || message.includes('500') || status === 'INTERNAL' || code === 500;
    const isPermissionDenied = message.includes('403') || message.includes('PERMISSION_DENIED') || status === 'PERMISSION_DENIED' || code === 403;

    if (isPermissionDenied) {
      throw new Error("API Key Permission Denied (403). Please ensure you have selected a valid API key in the settings and that the Gemini API is enabled for your project.");
    }
    
    if (retries > 0 && (isRateLimit || isInternal)) {
      const delay = isRateLimit ? (15000 + Math.random() * 10000) : (RETRY_DELAY_BASE * (MAX_RETRIES - retries + 1));
      console.warn(`Studio Pipeline: ${isRateLimit ? 'Rate limit' : 'Internal error'}. Retrying in ${Math.round(delay)}ms... (${retries} left)`);
      await sleep(delay);
      return callWithRetry(fn, retries - 1);
    }
    throw error;
  }
}

/**
 * Iteratively extracts text from a document to bypass the output token limit.
 */
export async function extractTextFromDocument(
  base64Data: string, 
  mimeType: string, 
  onProgress?: (p: number, s: string) => void
): Promise<string> {
  // Create instance right before call to ensure latest key from platform dialog
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || "";
  const ai = new GoogleGenAI({ apiKey });
  let fullText = "";
  let lastAnchor = "";
  const maxPasses = 12;

  for (let pass = 1; pass <= maxPasses; pass++) {
    if (onProgress) onProgress(Math.round((pass / maxPasses) * 100), `AI Extraction Pass ${pass}...`);

    const extractionPrompt = `
      TASK: Extract the full text from this document.
      ${pass > 1 ? `CONTINUATION: I have already extracted up to the segment ending with: "${lastAnchor}". Start exactly where that left off.` : "Start from the very beginning."}
      
      RULES:
      - Return ONLY the raw text.
      - Remove headers, footers, and page numbers.
      - Format for a clean audiobook script.
      - If you reach the end of the document, append "[DOC_END]" at the very end.
    `;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          {
            parts: [
              { inlineData: { data: base64Data, mimeType: mimeType } },
              { text: extractionPrompt }
            ]
          }
        ]
      });

      const extracted = response.text || "";
      if (extracted.trim().length < 50 && pass > 1) break; 
      
      fullText += extracted.replace("[DOC_END]", "").trim() + "\n\n";
      
      if (extracted.includes("[DOC_END]")) break;

      lastAnchor = extracted.slice(-150).trim();
    } catch (e: any) {
      console.error(`Pass ${pass} failed:`, e);
      if (pass === 1) throw e;
      break; 
    }
  }

  return fullText.trim();
}

async function preprocessText(text: string, ai: GoogleGenAI): Promise<string> {
  if (text.length > 5000) return text;
  
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Normalize this script for speech synthesis. Return only the text: ${text}`,
    });
    return response.text || text;
  } catch {
    return text;
  }
}

export function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function decodeAudioData(
  data: Uint8Array,
  ctx: BaseAudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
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

export async function resampleBuffer(buffer: AudioBuffer, targetRate: number): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetRate) return buffer;
  const offlineCtx = new OfflineAudioContext(
    buffer.numberOfChannels,
    Math.ceil(buffer.duration * targetRate),
    targetRate
  );
  const source = offlineCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(offlineCtx.destination);
  source.start(0);
  return await offlineCtx.startRendering();
}

export function concatenateAudioBuffers(buffers: AudioBuffer[], context: BaseAudioContext): AudioBuffer {
  // STRICT CHECK: Ensure every single chunk was successfully synthesized
  const missingIndices = buffers.map((b, i) => b ? null : i).filter(i => i !== null);
  if (missingIndices.length > 0) {
    throw new Error(`Mastering Error: Segments ${missingIndices.map(i => (i as number) + 1).join(', ')} are missing. The pipeline failed to recover these tracks.`);
  }
  
  const totalLength = buffers.reduce((acc, buf) => acc + buf.length, 0);
  const result = context.createBuffer(
    buffers[0].numberOfChannels,
    totalLength,
    buffers[0].sampleRate
  );

  for (let channel = 0; channel < buffers[0].numberOfChannels; channel++) {
    let offset = 0;
    const channelData = result.getChannelData(channel);
    for (const buf of buffers) {
      channelData.set(buf.getChannelData(channel), offset);
      offset += buf.length;
    }
  }
  return result;
}

export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const bufferArray = new ArrayBuffer(length);
  const view = new DataView(bufferArray);
  let pos = 0;

  const setUint16 = (data: number) => { view.setUint16(pos, data, true); pos += 2; };
  const setUint32 = (data: number) => { view.setUint32(pos, data, true); pos += 4; };

  setUint32(0x46464952); 
  setUint32(length - 8);
  setUint32(0x45564157); 
  setUint32(0x20746d66); 
  setUint32(16);
  setUint16(1);
  setUint16(numOfChan);
  setUint32(buffer.sampleRate);
  setUint32(buffer.sampleRate * 2 * numOfChan);
  setUint16(numOfChan * 2);
  setUint16(16);
  setUint32(0x61746164); 
  setUint32(length - pos - 4);

  const channels = [];
  for (let i = 0; i < buffer.numberOfChannels; i++) channels.push(buffer.getChannelData(i));

  let offset = 0;
  while (pos < length) {
    for (let i = 0; i < numOfChan; i++) {
      let sample = Math.max(-1, Math.min(1, channels[i][offset]));
      sample = (sample < 0 ? sample * 0x8000 : sample * 0x7FFF) | 0; 
      view.setInt16(pos, sample, true); 
      pos += 2;
    }
    offset++;
  }
  return new Blob([bufferArray], { type: 'audio/wav' });
}

const CHUNK_SIZE = 2000; 

function chunkText(text: string): string[] {
  const chunks: string[] = [];
  const paragraphs = text.split(/\n\n+/);
  let currentChunk = "";

  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;

    if ((currentChunk.length + trimmedPara.length + 2) <= CHUNK_SIZE) {
      currentChunk += (currentChunk ? "\n\n" : "") + trimmedPara;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk);
        currentChunk = "";
      }

      if (trimmedPara.length <= CHUNK_SIZE) {
        currentChunk = trimmedPara;
      } else {
        // Paragraph is too long, split into sentences
        const sentences = trimmedPara.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || [trimmedPara];
        for (const sentence of sentences) {
          const trimmedSentence = sentence.trim();
          if (!trimmedSentence) continue;

          if ((currentChunk.length + trimmedSentence.length + 1) <= CHUNK_SIZE) {
            currentChunk += (currentChunk ? " " : "") + trimmedSentence;
          } else {
            if (currentChunk) {
              chunks.push(currentChunk);
              currentChunk = "";
            }
            
            if (trimmedSentence.length <= CHUNK_SIZE) {
              currentChunk = trimmedSentence;
            } else {
              // Sentence is still too long (very rare), split by words
              const words = trimmedSentence.split(/\s+/);
              for (const word of words) {
                if ((currentChunk.length + word.length + 1) <= CHUNK_SIZE) {
                  currentChunk += (currentChunk ? " " : "") + word;
                } else {
                  if (currentChunk) chunks.push(currentChunk);
                  currentChunk = word;
                }
              }
            }
          }
        }
      }
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  return chunks;
}

export const generateSpeech = async (
  settings: GenerationSettings, 
  onProgress?: (progress: number, status?: string) => void
): Promise<string> => {
  // Create instance right before call to ensure latest key from platform dialog
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || "";
  const ai = new GoogleGenAI({ apiKey });
  
  if (onProgress) onProgress(1, "Pre-processing Script...");
  const cleanedText = await preprocessText(settings.text, ai);
  
  const chunks = chunkText(cleanedText);
  if (chunks.length === 0) throw new Error("Script processing yielded no usable text.");

  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  const audioBuffers: AudioBuffer[] = new Array(chunks.length);
  let completedCount = 0;

  const processBatch = async (startIndex: number) => {
    const endIndex = Math.min(startIndex + CONCURRENCY_LIMIT, chunks.length);
    const promises = [];

    for (let i = startIndex; i < endIndex; i++) {
      promises.push((async (chunkIndex: number) => {
        const prevContext = chunkIndex > 0 ? chunks[chunkIndex - 1].slice(-300) : "";
        const nextContext = chunkIndex < chunks.length - 1 ? chunks[chunkIndex + 1].slice(0, 300) : "";

        const prompt = `
[Persona: ${settings.voice}]
[Mood: ${settings.style}]
[Directives: ${settings.emphasis}, ${settings.resonance}, ${settings.speed}x]
${settings.customDirective ? `[Creative Note: ${settings.customDirective}]` : ''}

[CONTEXTUAL GUIDANCE]
Maintain perfect consistency with the preceding and following text. 
Do not change pitch, pace, or emotional intensity abruptly unless the script explicitly demands it.
${prevContext ? `[PREVIOUS TEXT ENDING]: ...${prevContext}` : '[START OF SCRIPT]'}
${nextContext ? `[FOLLOWING TEXT STARTING]: ${nextContext}...` : '[END OF SCRIPT]'}

SCRIРT DATA TO SYNTHESIZE:
${chunks[chunkIndex]}
        `.trim();

        try {
          const response = await callWithRetry(() => ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: prompt }] }],
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: settings.voice,
                  },
                },
              },
            },
          }));

          const part = response.candidates?.[0]?.content?.parts?.[0];
          const base64Audio = part?.inlineData?.data;
          
          if (!base64Audio) {
            const textResponse = part?.text || response.text;
            const safetyReason = response.candidates?.[0]?.finishReason;
            throw new Error(
              `Segment ${chunkIndex + 1} failed. ` + 
              (textResponse ? `Model Response: "${textResponse}" ` : "") +
              (safetyReason ? `Finish Reason: ${safetyReason}` : "No audio data returned.")
            );
          }

          audioBuffers[chunkIndex] = await decodeAudioData(decode(base64Audio), audioCtx, 24000, 1);
          
          // Validation: Check for suspiciously short audio (potential silent failure or safety block)
          if (audioBuffers[chunkIndex].duration < 0.2 && chunks[chunkIndex].trim().length > 20) {
            throw new Error(
              `Segment ${chunkIndex + 1} produced suspiciously short audio (${audioBuffers[chunkIndex].duration.toFixed(2)}s). ` +
              `This often happens if the AI safety filter blocks the content or the model fails to narrate the text.`
            );
          }

          completedCount++;
          
          if (onProgress) {
            const percent = Math.round((completedCount / chunks.length) * 94) + 2;
            onProgress(percent, `Parallel Processing: ${completedCount}/${chunks.length} tracks...`);
          }
        } catch (err: any) {
          console.error(`Parallel failure on Chunk ${chunkIndex}:`, err);
          throw err; // Propagate error for the UI to handle
        }
      })(i));
    }

    await Promise.all(promises);
  };

  for (let i = 0; i < chunks.length; i += CONCURRENCY_LIMIT) {
    await processBatch(i);
    if (i + CONCURRENCY_LIMIT < chunks.length) {
      await sleep(BATCH_COOLDOWN);
    }
  }

  if (onProgress) onProgress(98, "Mastering Channel Output...");
  let finalBuffer = concatenateAudioBuffers(audioBuffers, audioCtx);
  const targetRate = QUALITY_MAP[settings.quality];
  if (targetRate !== 24000) {
    finalBuffer = await resampleBuffer(finalBuffer, targetRate);
  }

  const blob = audioBufferToWavBlob(finalBuffer);
  return URL.createObjectURL(blob);
};
