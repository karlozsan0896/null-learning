import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/pages',use:{baseURL:'http://127.0.0.1:4177/null-learning/',headless:true,browserName:'chromium',channel:process.env.NULL_BROWSER_CHANNEL==='chromium'?undefined:'msedge'},webServer:{command:'node scripts/serve-pages.mjs',url:'http://127.0.0.1:4177/null-learning/',reuseExistingServer:!process.env.CI}});
