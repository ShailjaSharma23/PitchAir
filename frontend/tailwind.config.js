/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        pitch: {
          50: '#f0fdf4',
          100: '#dcfce7',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#14532d',
          950: '#0b2f1a',
        },
        canvas: '#f4f6f3',
        ink: '#13201b',
      },
      boxShadow: {
        card: '0 1px 2px rgba(19, 32, 27, 0.04), 0 6px 20px -10px rgba(19, 32, 27, 0.08)',
      },
    },
  },
  plugins: [],
};
