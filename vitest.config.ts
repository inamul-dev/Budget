import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/utils/calculations.test.ts',
      'src/utils/currency.test.ts',
      'src/utils/forecast.test.ts',
      'src/utils/lifeProjection.test.ts',
      'src/utils/finance.test.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/utils/calculations.ts',
        'src/utils/currency.ts',
        'src/utils/forecast.ts',
        'src/utils/lifeProjection.ts',
      ],
    },
  },
});
