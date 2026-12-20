// ESLint flat config for Rocket Wars
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    js.configs.recommended,
    // Lint this config file with Node globals (CommonJS, hence the .cjs extension)
    {
        files: ['eslint.config.cjs'],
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
    // Root Node scripts and unit tests: ES modules run by Node
    {
        files: ['update-version.js', 'tests/**/*.js', 'scripts/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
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
    },
    // Game rules in src/core must stay free of Phaser and the browser, so they can run
    // in Node (unit tests now, possibly a game server later). Only plain JavaScript globals.
    {
        files: ['src/core/**/*.js'],
        languageOptions: {
            globals: {
                ...globals.es2021,
                Phaser: 'off',
                window: 'off',
                document: 'off',
                localStorage: 'off'
            }
        },
        rules: {
            'no-restricted-imports': ['error', {
                patterns: [{ group: ['../*', '!../core/*'], message: 'src/core must only import from src/core, so it stays free of Phaser and the browser.' }]
            }]
        }
    }
];
