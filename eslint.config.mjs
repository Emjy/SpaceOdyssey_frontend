import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

// Note : les règles « React Compiler » ci-dessous sont en avertissement car le code existant
// (CatalogView, useNasaMedia, useWikipedia) les enfreint. À repasser en erreur une fois ces
// fichiers corrigés.
const config = [
    ...nextCoreWebVitals,
    {
        rules: {
            'react-hooks/set-state-in-effect': 'warn',
            'react-hooks/immutability': 'warn',
            'react-hooks/refs': 'warn',
        },
    },
    {
        ignores: ['.next/**', 'public/**', 'scripts/visual/out/**', 'scripts/bench/out/**', '.superpowers/**', 'coverage/**'],
    },
];

export default config;
