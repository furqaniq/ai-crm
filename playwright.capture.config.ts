import baseConfig from './playwright.config';

export default {
  ...baseConfig,
  testIgnore: [],
  testMatch: /.*\.capture\.spec\.ts/,
  timeout: 180_000,
};
