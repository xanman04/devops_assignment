// SAST for the static UI: no unsafe HTML sinks, no code from strings, no undefined or unused names.
import js from '@eslint/js';
import globals from 'globals';
import noUnsanitized from 'eslint-plugin-no-unsanitized';

export default [
  js.configs.recommended,
  noUnsanitized.configs.recommended,
  {
    files: ['ui/**/*.js'],
    languageOptions: {ecmaVersion: 'latest', sourceType: 'module', globals: globals.browser},
    rules: {'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error', 'no-script-url': 'error'},
  },
];
