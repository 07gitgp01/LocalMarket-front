/** @type {import('tailwindcss').Config} */
// Tailwind sert d'utilitaires de mise en page. Les couleurs de marque pointent
// vers les design tokens CSS (src/styles/_tokens.scss) : une seule source de vérité.
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  corePlugins: {
    // Le reset de base est géré dans styles.scss (compatibilité Angular Material).
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'var(--primary)',
          hover: 'var(--primary-hover)',
          soft: 'var(--primary-soft)',
          tint: 'var(--primary-tint)'
        },
        accent: {
          DEFAULT: 'var(--accent)',
          soft: 'var(--accent-soft)'
        },
        surface: {
          DEFAULT: 'var(--surface)',
          muted: 'var(--surface-muted)'
        },
        ink: {
          DEFAULT: 'var(--text)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)'
        },
        line: 'var(--border)'
      },
      fontFamily: {
        heading: ['Poppins', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        card: 'var(--radius-lg)'
      },
      boxShadow: {
        card: 'var(--shadow-sm)',
        raised: 'var(--shadow-md)'
      },
      maxWidth: {
        container: 'var(--container)'
      }
    }
  },
  plugins: []
};
