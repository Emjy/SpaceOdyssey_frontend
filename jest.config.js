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
};

// three/addons (OrbitControls) est publié en ESM : Jest doit le transformer. next/jest impose
// ses propres transformIgnorePatterns, on remplace donc celui qui exclut tout node_modules.
module.exports = async () => {
    const config = await createJestConfig(customJestConfig)();
    config.transformIgnorePatterns = config.transformIgnorePatterns.map((pattern) => (
        pattern.includes('node_modules') ? '/node_modules/(?!three/)' : pattern
    ));
    return config;
};
