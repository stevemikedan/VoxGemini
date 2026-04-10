
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// Shim process.env for the browser environment
// This allows the platform to inject API keys at runtime
if (typeof (window as any).process === 'undefined') {
  (window as any).process = { env: {} };
}

// Fallback to build-time variables if runtime ones are missing
// @ts-ignore - these are injected by Vite define
if (typeof process !== 'undefined' && process.env) {
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || (import.meta as any).env?.VITE_GEMINI_API_KEY;
  process.env.API_KEY = process.env.API_KEY || process.env.GEMINI_API_KEY;
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
