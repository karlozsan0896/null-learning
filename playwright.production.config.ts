import { defineConfig } from '@playwright/test';
import config from './playwright.config';
export default defineConfig({...config,use:{...config.use,baseURL:'http://127.0.0.1:4175'},webServer:{command:'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4175 --strictPort --bypass-lock',url:'http://127.0.0.1:4175',reuseExistingServer:!process.env.CI}});
