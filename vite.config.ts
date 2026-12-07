import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

//base harus sama dengan nama repo supaya jalan di github pages
export default defineConfig({
    base: '/post-now/',
    plugins: [react(), tailwindcss()],
})
