import js from '@eslint/js'
import ts from 'typescript-eslint'

export default [
  { ignores: ['.local/**', 'dist/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { rules: { 'no-undef': 'off' } },
]
