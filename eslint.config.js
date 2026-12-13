import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
    {
        ignores: ['lib/client.js', 'node_modules/**', 'assets/**', 'docs/**', 'materials/**'],
    },
    js.configs.recommended,
    {
        linterOptions: { reportUnusedDisableDirectives: true },
        rules: {
            // 这两条是 ESLint 10 新增的风格规则：在 try/catch 兜底、防御性初始化
            // 这类写法上误报偏多，保留 no-undef / no-unused-vars 作为主要价值。
            'no-useless-assignment': 'off',
            'preserve-caught-error': 'off',
        },
    },
    {
        files: ['src/client/**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: {
                ...globals.browser,
                __PLUGIN_VERSION__: 'readonly',
            },
        },
        plugins: { 'react-hooks': reactHooks },
        rules: {
            'react-hooks/rules-of-hooks': 'error',
            // 客户端统一用 ref 读取最新值（cfgRef / playingRef / intentRef 等），
            // 订阅与回调刻意只依赖稳定引用，避免每次渲染重建事件流、视频层和监听。
            // exhaustive-deps 对这套写法全是误报（会要求把 ref 拆进依赖数组），
            // 故关闭；调用顺序仍由 rules-of-hooks 把关。
            'react-hooks/exhaustive-deps': 'off',
            'no-unused-vars': [
                'warn',
                { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' },
            ],
            'no-empty': ['error', { allowEmptyCatch: true }],
        },
    },
    {
        files: [
            'lib/**/*.js',
            'scripts/**/*.mjs',
            'test/**/*.js',
            'e2e/**/*.js',
            'eslint.config.js',
            'playwright.config.js',
        ],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: { ...globals.node },
        },
        rules: {
            'no-unused-vars': [
                'warn',
                { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' },
            ],
            'no-empty': ['error', { allowEmptyCatch: true }],
        },
    },
    {
        files: ['test/**/*.js'],
        rules: {
            // 测试里的假流用空 generator 占位，不需要 yield。
            'require-yield': 'off',
        },
    },
];
