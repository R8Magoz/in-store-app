/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        oliva: 'var(--color-oliva)',
        azulejo: {
          DEFAULT: 'var(--color-azulejo)',
          hover: 'var(--color-azulejo-hover)',
        },
        teja: {
          DEFAULT: 'var(--color-teja)',
          hover: 'var(--color-teja-hover)',
        },
        sol: 'var(--color-sol)',
        harina: 'var(--color-harina)',
        sal: 'var(--color-sal)',
        text: {
          DEFAULT: 'var(--color-text)',
          muted: 'var(--color-text-muted)',
          faint: 'var(--color-text-faint)',
        },
        border: {
          DEFAULT: 'var(--color-border)',
          light: 'var(--color-border-light)',
        },
        'surface-warm': 'var(--color-surface-warm)',
        approved: {
          bg: 'var(--color-approved-bg)',
          text: 'var(--color-approved-text)',
        },
        rejected: {
          bg: 'var(--color-rejected-bg)',
          text: 'var(--color-rejected-text)',
        },
        pending: {
          bg: 'var(--color-pending-bg)',
          text: 'var(--color-pending-text)',
        },
        danger: 'var(--color-danger)',
        'alpha-teja': {
          4: 'var(--alpha-teja-04)',
          7: 'var(--alpha-teja-07)',
          9: 'var(--alpha-teja-09)',
          20: 'var(--alpha-teja-20)',
        },
      },
      fontFamily: {
        sans: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 4px var(--alpha-black-06)',
        'card-hover': '0 3px 10px var(--alpha-black-09)',
      },
      transitionTimingFunction: {
        brand: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      transitionDuration: {
        micro: '150ms',
        standard: '200ms',
      },
    },
  },
  plugins: [],
};
