import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

export default createConfigForNuxt({
  features: { stylistic: false },
}).append({
  ignores: ['.output/**', '.nuxt/**', '.data/**', 'node_modules/**', 'playwright-report/**', 'test-results/**', 'installer/build/**'],
}).append({
  rules: {
    'vue/multi-word-component-names': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
  },
})
