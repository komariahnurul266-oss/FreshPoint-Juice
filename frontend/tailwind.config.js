/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        avocado: { 50: '#f3f7ed', 100: '#e5eed7', 500: '#668d3c', 600: '#527431', 700: '#3e5928' },
        mango: { 50: '#fff7e8', 100: '#ffedc8', 400: '#f6ad3c', 500: '#ed941c', 600: '#d67612' }
      },
      boxShadow: { card: '0 12px 32px rgba(37, 56, 28, .07)' }
    }
  },
  plugins: []
};
