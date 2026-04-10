
export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
export type AudioQuality = 'high' | 'medium' | 'low';

export interface VoiceOption {
  id: VoiceName;
  label: string;
  description: string;
  gender: 'Male' | 'Female' | 'Neutral';
  tags: string[];
}

export interface GenerationSettings {
  voice: VoiceName;
  speed: number;
  style: string;
  emotion: string;
  resonance: string;
  emphasis: string;
  customDirective: string;
  text: string;
  quality: AudioQuality;
}

export interface AudioHistoryItem {
  id: string;
  timestamp: number;
  text: string;
  audioUrl: string;
  settings: GenerationSettings;
}

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}
