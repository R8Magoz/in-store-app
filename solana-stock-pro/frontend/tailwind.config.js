/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        solana: {
          bg: '#F5F0EA',
          primary: '#3C0A37',
          hover: '#52114B',
          light: 'rgba(60,10,55,0.07)',
          terracotta: '#C4622D',
          violet: '#7A4F9A',
          border: 'rgba(60,10,55,0.1)',
          muted: 'rgba(60,10,55,0.6)',
        },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 4px 20px rgba(60,10,55,0.05)',
        floating: '0 10px 40px rgba(60,10,55,0.1)',
      },
    },
  },
  plugins: [],
};
