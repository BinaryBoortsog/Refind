module.exports = { transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }] }, moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' } };
