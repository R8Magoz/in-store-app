/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    // The six text styles only (BRAND.md, "Type"); Tailwind's own sizes (text-sm, text-lg...) are gone.
    fontSize: {
      page: ['var(--text-page)', { lineHeight: '1.25', fontWeight: '600' }],
      section: ['var(--text-section)', { lineHeight: '1.35', fontWeight: '600' }],
      card: ['var(--text-card)', { lineHeight: '1.4', fontWeight: '600' }],
      body: ['var(--text-body)', { lineHeight: '1.5' }],
      kpi: ['var(--text-kpi)', { lineHeight: '1', fontWeight: '700' }],
      secondary: ['var(--text-secondary)', { lineHeight: '1.4' }],
      input: ['var(--text-input)', { lineHeight: '1.5' }],
    },
    extend: {
      colors: {
        oliva: 'var(--color-oliva)',
        azulejo: {
          DEFAULT: 'var(--color-azulejo)',
          hover: 'var(--color-azulejo-hover)',
          strong: 'var(--color-azulejo-strong)',
          soft: 'var(--color-azulejo-soft)',
        },
        teja: {
          DEFAULT: 'var(--color-teja)',
          hover: 'var(--color-teja-hover)',
        },
        link: 'var(--color-link)',
        sol: 'var(--color-sol)',
        'sol-border': 'var(--color-sol-border)',
        'obligatorio-bg': 'var(--color-obligatorio-bg)',
        'obligatorio-border': 'var(--color-obligatorio-border)',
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
        status: {
          rotura: 'var(--color-status-rotura)',
          casi: 'var(--color-status-casi)',
          maximo: 'var(--color-status-maximo)',
          ok: 'var(--color-status-ok)',
        },
        flag: 'var(--color-flag)',
        aviso: {
          bg: 'var(--color-aviso-bg)',
          border: 'var(--color-aviso-border)',
          text: 'var(--color-aviso-text)',
        },
        'alpha-teja': {
          4: 'var(--alpha-teja-04)',
          7: 'var(--alpha-teja-07)',
          9: 'var(--alpha-teja-09)',
          20: 'var(--alpha-teja-20)',
        },
      },
      fontFamily: {
        sans: [
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        control: 'var(--radius-control)',
        card: 'var(--radius-card)',
        dialog: 'var(--radius-dialog)',
      },
      minHeight: {
        target: 'var(--target-min)',
      },
      minWidth: {
        target: 'var(--target-min)',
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
