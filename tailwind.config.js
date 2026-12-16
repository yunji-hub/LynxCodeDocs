/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', './src/**/*.{less,css}'],
  theme: {
    extend: {
      boxShadow: {
        'gary-144-5': '0 0 10px 1px rgba(114, 114, 114, 0.5)',
        'gary-144-2': '0 0 10px 1px rgba(114, 114, 114, 0.2)',
      },
    },
  },
  plugins: [],
};
