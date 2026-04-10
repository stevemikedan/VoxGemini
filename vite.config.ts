import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react()],
      define: {
        // DO NOT hardcode API keys here. Defining them as 'process.env.KEY' 
        // ensures they are evaluated at runtime in the browser, allowing 
        // the platform to inject the correct key for published apps.
        'process.env.API_KEY': 'process.env.API_KEY',
        'process.env.GEMINI_API_KEY': 'process.env.GEMINI_API_KEY',
        'process.env.NODE_ENV': JSON.stringify(mode),
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
