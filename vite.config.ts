import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // Only the dev server uses the config whose entry file supplies a fake identity.
    cloudflare({ configPath: command === 'serve' ? './wrangler.dev.jsonc' : './wrangler.jsonc' }),
  ],
  environments: {
    client: {
      build: { rolldownOptions: { input: { index: './index.html', setup: './setup.html' } } },
    },
  },
}))
