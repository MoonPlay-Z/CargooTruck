import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
    },
  },
  {
    // Regla de oro de la arquitectura: domain/ tiene CERO dependencias externas.
    files: ['src/shared/domain/**/*.ts', 'src/modules/**/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'typeorm', message: 'domain/ no puede depender de TypeORM' },
            { name: 'pg', message: 'domain/ no puede depender de pg' },
            { name: 'bullmq', message: 'domain/ no puede depender de BullMQ' },
            { name: 'ioredis', message: 'domain/ no puede depender de Redis' },
            { name: 'class-validator', message: 'domain/ no puede depender de class-validator' },
            { name: 'class-transformer', message: 'domain/ no puede depender de class-transformer' },
            { name: 'jsonwebtoken', message: 'domain/ no puede depender de JWT' },
          ],
          patterns: [
            { group: ['@nestjs/*'], message: 'domain/ no puede depender de NestJS' },
            { group: ['@shared/infrastructure/*'], message: 'domain/ no puede depender de infrastructure/' },
            { group: ['@shared/presentation/*'], message: 'domain/ no puede depender de presentation/' },
          ],
        },
      ],
    },
  },
  {
    // application/ sólo conoce puertos, nunca adaptadores concretos.
    files: ['src/shared/application/**/*.ts', 'src/modules/**/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@shared/infrastructure/*'], message: 'application/ sólo conoce puertos' },
            { group: ['@modules/*/infrastructure/*'], message: 'application/ sólo conoce puertos' },
          ],
        },
      ],
    },
  },
);
