import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], base: process.env.NULL_BASE_PATH??'./', worker: { format: 'es' } });
