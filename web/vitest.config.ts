/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// `getViteConfig` — testy komponentów .astro przez Container API (renderowanie do HTML bez przeglądarki).
export default getViteConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // tokens.css przetwarzany w testach: BaseLayout czyta z niego `?raw` kolor theme-color (SPEC-014 AC-5)
    css: { include: [/tokens\.css/] },
  },
});
