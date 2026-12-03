function alphaVar(name) {
  return ({ opacityValue }) => {
    if (opacityValue === undefined || opacityValue === '1') {
      return `var(${name})`
    }
    return `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`
  }
}

function makeScale(prefix) {
  return {
    50: alphaVar(`--${prefix}-50`),
    100: alphaVar(`--${prefix}-100`),
    200: alphaVar(`--${prefix}-200`),
    300: alphaVar(`--${prefix}-300`),
    400: alphaVar(`--${prefix}-400`),
    500: alphaVar(`--${prefix}-500`),
    600: alphaVar(`--${prefix}-600`),
    700: alphaVar(`--${prefix}-700`),
    800: alphaVar(`--${prefix}-800`),
    900: alphaVar(`--${prefix}-900`),
    950: alphaVar(`--${prefix}-950`),
  }
}

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        text: makeScale('text'),
        background: makeScale('background'),
        primary: makeScale('primary'),
        secondary: makeScale('secondary'),
        accent: makeScale('accent'),
      },
      fontFamily: {
        heading: ['"Della Respira"', 'Georgia', 'serif'],
        body: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
