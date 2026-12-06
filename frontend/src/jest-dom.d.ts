import '@testing-library/jest-dom/vitest';
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';

declare module 'vitest' {
  // biome-ignore lint/suspicious/noExplicitAny: the official jest-dom <-> vitest augmentation requires `any` for these matcher generics
  interface Assertion<T = any, R = any> extends TestingLibraryMatchers<any, T> {}
}
