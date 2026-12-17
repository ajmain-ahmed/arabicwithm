import { defineConfig } from '@playwright/test';
import base from './playwright.spotlight-manual.config';
process.env.AWM_TEST_READER_IMPROVEMENTS = '1';
export default defineConfig({ ...base, testMatch: ['**/reader-improvements.pw.ts', '**/admin-chapter-visibility.pw.ts', '**/reader-pagination.pw.ts'] });
