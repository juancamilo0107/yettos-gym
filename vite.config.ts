import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Rutas relativas: funciona sin importar mayúsculas en el nombre del repositorio.
  base: './',
  plugins: [react(), tailwindcss()],
})
