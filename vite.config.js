import {defineConfig} from 'vite';
import {resolve} from 'node:path';
export default defineConfig({build:{rollupOptions:{input:{comparison:resolve(import.meta.dirname,'compare.html'),main:resolve(import.meta.dirname,'index.html'),drift:resolve(import.meta.dirname,'drift.html')}}}});
