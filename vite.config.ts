import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

// ESTADO_LOCAL permite rodar o `npm run dev` com outro banco/R2 local (ex.: testes de login com
// um banco descartável). Sem ela, usa o padrão .wrangler/state.
const estadoLocal = process.env.ESTADO_LOCAL;

export default defineConfig({
  plugins: [react(), cloudflare(estadoLocal ? { persistState: { path: estadoLocal } } : {})],
});
