import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], server:{watch:{ignored:['**/test-results/**','**/playwright-report/**','**/dist/**','**/dist-pages/**','**/dist-cli/**']}}, base: process.env.NULL_BASE_PATH??'./', worker: { format: 'es' } });
