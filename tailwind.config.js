/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{vue,js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        dark: '#1a1a1a',
        'gray-light': '#f5f5f5',
        'purple-light': '#e8d5f2',
        'purple-dark': '#5b3a7a',
        purple: { DEFAULT: '#c4a7d6' },
        'orange-dark': '#b45309',
        orange: { DEFAULT: '#ff9800' },
        'green-dark': '#1b5e20',
        alert: '#dc2626',
        danger: '#dc2626',
        'danger-text': '#b91c1c',
        gray: { DEFAULT: '#666666' },
      },
      borderWidth: {
        3: '3px',
      },
      fontFamily: {
        heading: ['Mali', 'Mitr', 'Noto Sans Thai', 'sans-serif'],
        body: ['Mitr', 'Noto Sans Thai', 'sans-serif'],
        mono: ['Bai Jamjuree', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
        code: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'Bai Jamjuree', 'monospace'],
        mali: ['Mali', 'Mitr', 'Noto Sans Thai', 'sans-serif'],
        mitr: ['Mitr', 'Noto Sans Thai', 'sans-serif'],
      },
      fontSize: {
        h1: ['32px', { lineHeight: '1.25', fontWeight: '700' }],
        h2: ['26px', { lineHeight: '1.25', fontWeight: '700' }],
        h3: ['18px', { lineHeight: '1.3', fontWeight: '700' }],
        body: ['16px', { lineHeight: '1.5' }],
        badge: ['11px', { lineHeight: '1', fontWeight: '700' }],
      },
      boxShadow: {
        card: '5px 5px 0 #1a1a1a',
        'card-hover': '8px 8px 0 #1a1a1a',
        hero: '0 6px 0 rgba(26,26,26,0.18)',
        navbar: '0 4px 0 rgba(26,26,26,0.15)',
        'offset-xs': '2px 2px 0 #1a1a1a',
        'offset-sm': '3px 3px 0 #1a1a1a',
        'offset-sm-hover': '5px 5px 0 #1a1a1a',
        offset: '5px 5px 0 #1a1a1a',
        'offset-hover': '8px 8px 0 #1a1a1a',
        'offset-lg': '8px 8px 0 #1a1a1a',
      },
      backgroundImage: {
        'gradient-hero': 'linear-gradient(135deg, #e8d5f2 0%, #c4a7d6 100%)',
      },
      borderRadius: {
        card: '16px',
      },
    },
  },
  plugins: [],
}
