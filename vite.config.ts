import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Resolve OpenChart through its published exports. No repository source aliases.
export default defineConfig({ base: './', plugins: [tailwindcss()] });
