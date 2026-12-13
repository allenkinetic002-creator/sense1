/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        vault: {
          pink: '#FF4D8D',
          orange: '#FF7A00',
          blue: '#2563EB',
          yellow: '#FFD600',
          mint: '#10B981',
          ink: '#111111',
          cream: '#FFFDF7',
        },
      },
      boxShadow: {
        card: '6px 6px 0px #111111',
        'card-sm': '4px 4px 0px #111111',
        'card-lg': '8px 8px 0px #111111',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};
