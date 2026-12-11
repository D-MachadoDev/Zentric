import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const env = loadEnv(mode, rootDir, '');

  const apiBaseUrl = env.VITE_API_BASE_URL ?? 'http://localhost:15433';
  // `Number(...)` nunca devuelve null/undefined, asi que `??` era codigo muerto:
  // un puerto vacio ("") producia NaN en lugar del valor por defecto.
  const devPort = env.VITE_PORT ? Number(env.VITE_PORT) : 15434;
  const previewPort = env.VITE_PREVIEW_PORT ? Number(env.VITE_PREVIEW_PORT) : 15435;
  const proxyTarget = env.VITE_PROXY_TARGET ?? 'http://localhost:15433';

  return {
    envDir: rootDir,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        {
          find: /^@zentric\/ui\/(.*)$/,
          replacement: fileURLToPath(new URL('./src/ui/$1', import.meta.url)),
        },
        {
          find: '@zentric/ui',
          replacement: fileURLToPath(new URL('./src/ui', import.meta.url)),
        },
      ],
    },
    define: {
      __API_BASE_URL__: JSON.stringify(apiBaseUrl),
    },
    server: {
      port: devPort,
      host: true,
      proxy: {
        '/api': { target: proxyTarget, changeOrigin: true },
        '/health': { target: proxyTarget, changeOrigin: true },
      },
    },
    preview: {
      port: previewPort,
      host: true,
    },
    build: {
      outDir: 'dist',
      sourcemap: mode !== 'production',
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          codeSplitting: {
            minSize: 20_000,
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-tanstack',
                test: /node_modules[\\/]@tanstack[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-ui',
                test: /node_modules[\\/](radix-ui|@radix-ui|lucide-react|sonner|clsx|tailwind-merge|class-variance-authority)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-zod',
                test: /node_modules[\\/]zod[\\/]/,
                priority: 20,
              },
              {
                name: 'app-ui',
                test: /[\\/]src[\\/]ui[\\/]/,
                priority: 18,
              },
              {
                name: 'app-core',
                test: /[\\/]src[\\/]core[\\/]/,
                priority: 18,
              },
              {
                name: 'app-shell',
                test: /[\\/]src[\\/](app|adapters)[\\/]/,
                priority: 18,
              },
              {
                name: 'portal-seller',
                test: /[\\/]src[\\/]features[\\/]seller[\\/]/,
                priority: 10,
              },
              {
                name: 'portal-ops',
                test: /[\\/]src[\\/]features[\\/](admin|supervisor|logistics|fulfillments|invoices|refunds|returns|warehouses|users)[\\/]/,
                priority: 10,
              },
              {
                name: 'portal-auth',
                test: /[\\/]src[\\/]features[\\/]auth[\\/]/,
                priority: 10,
              },
              {
                name: 'portal-legal',
                test: /[\\/]src[\\/]features[\\/]buyer[\\/](Legal|Terms|Privacy|Cookies|legalDocuments)/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      pool: 'threads',
      setupFiles: ['./vitest.setup.ts'],
      css: false,
      testTimeout: 15000,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html'],
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/**/*.{test,spec}.{ts,tsx}',
          'src/**/*.d.ts',
          'src/**/index.ts',
          'src/main.tsx',
          'src/domain/models/{Auth,Fulfillment,Health,Inventory,Invoice,Order,Product,Return,User,Warehouse}.ts',
          'src/domain/ports/**',
          'src/application/dto/**',
          'src/adapters/http/ZentricHttpClient.ts',
          'src/adapters/session/InMemorySession.ts',
          'src/app/routes/guards.ts',
        ],
      },
    },
  };
});
