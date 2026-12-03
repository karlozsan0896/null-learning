import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], optimizeDeps:{include:['@codemirror/lang-python']}, server:{watch:{ignored:['**/test-results/**','**/playwright-report/**','**/dist/**','**/dist-pages/**','**/dist-cli/**']}}, base: process.env.NULL_BASE_PATH??'./', worker: { format: 'es' } });
