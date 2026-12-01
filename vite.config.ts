import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  // The existing page modules still read the historical NEXT_PUBLIC_* names.
  // Expose only explicitly public browser configuration; never expose backend secrets.
  const publicEnv = loadEnv(mode, projectRoot, '');
  const apiUrl = publicEnv.VITE_API_URL || publicEnv.NEXT_PUBLIC_API_URL || '';
  const socketUrl = publicEnv.VITE_SOCKET_URL || publicEnv.NEXT_PUBLIC_SOCKET_URL || '';
  const stripePublishableKey = publicEnv.VITE_STRIPE_PUBLISHABLE_KEY || publicEnv.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || '';
  const vapidPublicKey = publicEnv.VITE_VAPID_PUBLIC_KEY || publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

  return {
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.NEXT_PUBLIC_API_URL': JSON.stringify(apiUrl),
      'process.env.NEXT_PUBLIC_SOCKET_URL': JSON.stringify(socketUrl),
      'process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY': JSON.stringify(stripePublishableKey),
      'process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY': JSON.stringify(vapidPublicKey),
    },
    resolve: {
      alias: {
        '@': projectRoot,
        // Compatibility adapters for page modules originally authored against Next.js APIs.
        // Vite remains the only active frontend runtime; these are not a second app router.
        'next/navigation': path.resolve(projectRoot, './src/lib/next-navigation.tsx'),
        'next/link': path.resolve(projectRoot, './src/lib/next-link.tsx'),
        'next/dynamic': path.resolve(projectRoot, './src/lib/next-dynamic.tsx'),
      },
    },
    server: {
      // HMR can be disabled in constrained editing environments.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
