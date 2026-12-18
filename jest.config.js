const nextJest = require('next/jest');

const createJestConfig = nextJest({
    dir: './',
});

const customJestConfig = {
    moduleDirectories: ['node_modules', '<rootDir>/'],
    testEnvironment: 'jest-environment-jsdom',
    setupFiles: ['<rootDir>/jest.setup.js'],
    setupFilesAfterEnv: ['<rootDir>/jest.setupAfterEnv.js'],
    testPathIgnorePatterns: ['/node_modules/', '/__tests__/helpers/', '/.next/', '/scripts/', '/.superpowers/'],
    // three/addons est publié en ESM : on laisse Jest le transformer.
    transformIgnorePatterns: ['/node_modules/(?!three/)'],
};

module.exports = createJestConfig(customJestConfig);
