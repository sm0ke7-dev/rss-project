/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          50:  '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#14532d',
          950: '#052e16',
        },
        earth: {
          50:  '#faf5ee',
          100: '#f2e8d6',
          200: '#e5ceac',
          300: '#d4ae7a',
          400: '#c49050',
          500: '#b67a38',
          600: '#9c622f',
          700: '#7e4b28',
          800: '#683e25',
          900: '#573323',
          950: '#2f1a11',
        },
      },
    },
  },
  plugins: [],
};
