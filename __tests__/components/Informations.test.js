import { render, screen } from '@testing-library/react';
import Informations from '../../components/Informations';
import { displayName } from '../../lib/bodyNames';

jest.mock('../../hooks/useWikipedia', () => ({ __esModule: true, default: () => ({ result: null, loading: false }) }));
jest.mock('../../hooks/useNasaMedia', () => ({ __esModule: true, default: () => ({ result: null, loading: false }) }));

const MILKY_WAY = { id: 'milkyway', name: 'Voie lactée', bodyType: 'Galaxy', numberOfStars: 2e11, starCount: 2e11 };
const SUN = { id: 'soleil', name: 'Soleil', englishName: 'Sun', bodyType: 'Star', avgTemp: 5778, meanRadius: 696340, mass: { massValue: 1.989, massExponent: 30 } };

test('passer de la galaxie au Soleil ne laisse aucune ligne fantôme', () => {
    const { rerender } = render(<Informations infos={MILKY_WAY} />);
    expect(screen.getAllByText('Étoiles')).toHaveLength(1);
    rerender(<Informations infos={SUN} />);
    rerender(<Informations infos={MILKY_WAY} />);
    rerender(<Informations infos={SUN} />);
    expect(screen.queryByText('Étoiles')).toBeNull();
    expect(screen.getByText('Soleil')).toBeTruthy();
});

test('valeur inconnue : pas de température à −273 °C', () => {
    render(<Informations infos={{ id: 'lune', name: 'La Lune', bodyType: 'Moon', avgTemp: 0 }} />);
    expect(screen.queryByText('Température')).toBeNull();
});

test('noms affichés en français, sans article', () => {
    expect(displayName({ id: 'terre', name: 'La Terre', englishName: 'Earth' })).toBe('Terre');
    expect(displayName({ id: 'lune', name: 'La Lune', englishName: 'Moon' })).toBe('Lune');
});
