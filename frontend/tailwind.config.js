/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans Thai"', '"Inter"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"IBM Plex Sans Thai"', 'sans-serif'],
      },
      colors: {
        obsidian: '#080B10',
        surface: '#0F141D',
        surfaceHover: '#151C29',
        borderSubtle: '#1E2736',
        volt: '#B5F23B',
        voltDim: '#8CC41E',
        cyanPulse: '#22D3EE',
        amberFuel: '#F59E0B',
        violetSleep: '#A78BFA',
        roseAlert: '#FB7185',
      },
      boxShadow: {
        glow: '0 0 40px -10px rgba(181, 242, 59, 0.25)',
      },
    },
  },
  plugins: [],
};
