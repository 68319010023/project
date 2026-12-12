import { APP_THEMES } from './src/lib/themes.js'

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{vue,js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        dark: 'rgb(var(--dark-rgb) / <alpha-value>)',
        nav: 'rgb(var(--nav-bg-rgb) / <alpha-value>)',
        'gray-light': 'rgb(var(--gray-light-rgb) / <alpha-value>)',
        'purple-light': 'rgb(var(--purple-light-rgb) / <alpha-value>)',
        'purple-dark': 'rgb(var(--purple-dark-rgb) / <alpha-value>)',
        purple: { DEFAULT: 'rgb(var(--purple-rgb) / <alpha-value>)' },
        'orange-dark': 'rgb(var(--orange-dark-rgb) / <alpha-value>)',
        orange: { DEFAULT: 'rgb(var(--orange-rgb) / <alpha-value>)' },
        'accent-soft': 'rgb(var(--accent-soft-rgb) / <alpha-value>)',
        'green-dark': 'rgb(var(--green-dark-rgb) / <alpha-value>)',
        alert: '#dc2626',
        danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        'danger-text': 'rgb(var(--danger-text-rgb) / <alpha-value>)',
        gray: { DEFAULT: 'rgb(var(--gray-rgb) / <alpha-value>)' },
      },
      backgroundColor: {
        white: 'rgb(var(--surface-rgb) / <alpha-value>)',
        dark: 'rgb(var(--control-dark-rgb) / <alpha-value>)',
      },
      borderColor: {
        dark: 'rgb(var(--border-rgb) / <alpha-value>)',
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
        card: '5px 5px 0 var(--shadow-color)',
        'card-hover': '8px 8px 0 var(--shadow-color)',
        hero: '0 6px 0 var(--shadow-soft)',
        navbar: '0 4px 0 var(--shadow-soft)',
        'offset-xs': '2px 2px 0 var(--shadow-color)',
        'offset-sm': '3px 3px 0 var(--shadow-color)',
        'offset-sm-hover': '5px 5px 0 var(--shadow-color)',
        offset: '5px 5px 0 var(--shadow-color)',
        'offset-hover': '8px 8px 0 var(--shadow-color)',
        'offset-lg': '8px 8px 0 var(--shadow-color)',
      },
      backgroundImage: {
        'gradient-hero': 'linear-gradient(135deg, var(--purple-light) 0%, var(--purple) 100%)',
      },
      borderRadius: {
        card: '16px',
      },
    },
  },
  plugins: [
    // Generate the first paint and the picker from the same color definitions.
    ({ addBase }) => {
      for (const theme of APP_THEMES) {
        const selector = theme.isDefault ? ':root' : `html[data-theme="${theme.id}"]`
        addBase({ [selector]: { ...theme.vars, colorScheme: theme.isDark ? 'dark' : 'light' } })
      }
    },
  ],
}
