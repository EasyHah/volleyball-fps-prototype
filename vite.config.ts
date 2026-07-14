import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173
  },
  test: {
    environment: 'node',
    globals: true,
    exclude: [...configDefaults.exclude, '**/.worktrees/**']
  }
});
