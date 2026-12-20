/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Geist', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', '"Noto Sans Tamil"', 'system-ui', 'sans-serif'],
        display: ['Geist', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', '"Noto Sans Tamil"', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        ink: {
          950: '#090D16',
          900: '#0F172A',
          800: '#1E293B',
        },
        brand: {
          50: '#F0FDFA',
          100: '#CCFBF1',
          200: '#99F6E4',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
          800: '#115E59',
          900: '#134E4A',
        },
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 1px 3px 0 rgba(15, 23, 42, 0.03)',
        soft: '0 8px 30px -12px rgba(15, 23, 42, 0.10)',
        phone: '0 24px 60px -18px rgba(9, 13, 22, 0.35)',
      },
    },
  },
  plugins: [],
};
