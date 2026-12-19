// ESLint flat config for Rocket Wars
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    js.configs.recommended,
    // Lint this config file (and root node scripts) with Node globals
    {
        files: ['eslint.config.cjs', 'update-version.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'commonjs',
            globals: {
                ...globals.node
            }
        },
        rules: {
            indent: ['warn', 4, { SwitchCase: 1 }]
        }
    },
    {
        files: ['src/**/*.{js,mjs,cjs}'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                ...globals.browser,
                Phaser: 'readonly'
            }
        },
        rules: {
            'no-unused-vars': ['warn', { args: 'after-used', argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
            'no-console': 'off',
            'no-empty': ['warn', { allowEmptyCatch: true }],
            'prefer-const': ['warn', { destructuring: 'all' }],
            'no-var': 'warn',
            'eqeqeq': ['warn', 'always'],
            'curly': ['warn', 'multi-line'],
            // Enforce 4-space indentation per project preference.
            // Deprecated in ESLint core (available until v11): move to @stylistic/indent before then.
            'indent': ['warn', 4, { SwitchCase: 1 }]
        }
    }
];
