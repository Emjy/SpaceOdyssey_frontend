import { IBM_Plex_Mono, Space_Grotesk } from 'next/font/google';
import '../styles/globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata = {
  title: 'SpaceOdyssey',
  description: 'Explorer la Voie lactée en 3D : étoiles proches, exoplanètes, système solaire et lunes.',
};

// Pas de zoom de la page (iOS agrandit sinon au toucher d'un champ, et le pincement agrandit l'interface) :
// la scène 3D a son propre zoom.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    // sur <html> : `:root` (globals.css) compose ses polices avec ces variables
    <html lang="fr" className={`${spaceGrotesk.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
