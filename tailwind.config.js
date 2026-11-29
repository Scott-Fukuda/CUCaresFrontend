/** @type {import('tailwindcss').Config} */
export default {
  // Everything that can carry a class name. The CDN build used to scan the
  // live DOM instead, which is why it never needed this list — and why it had
  // to ship a compiler to the browser.
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'cornell-red': '#B31B1B',
        'light-gray': '#F5F5F5',
      },
    },
  },
  plugins: [],
};
