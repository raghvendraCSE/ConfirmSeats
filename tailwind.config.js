/** Tailwind v3 build config (11 Dec 2026) — replaces the Play CDN
 *  (https://cdn.tailwindcss.com) so the CSS is compiled at build time
 *  instead of in the user's browser on every first load. Theme values are
 *  copied verbatim from the old inline tailwind.config in index.html. */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          navy: "#0B1F3F",
          slate: "#12305F",
          teal: "#008CFF",
          tealLight: "#5CB3FF",
          tealDark: "#0066CC",
          accent: "#C9A227",
          surface: "#FFFFFF",
        },
        /* MMT blue scale: every teal-* class in the app now renders blue. */
        teal: {
          50: "#EAF4FF",
          100: "#D6EBFF",
          200: "#BFE0FF",
          300: "#5CB3FF",
          400: "#1E9BFF",
          500: "#008CFF",
          600: "#0072E6",
          700: "#0066CC",
          800: "#005CB8",
          900: "#004A94",
        },
        /* Premium colour discipline (21 Dec 2026, Claude review):
           one navy/blue/gold family. Amber classes render metallic gold,
           rose renders true red, pink a gold tint, sky/blue the brand
           blue ramp, emerald the success green. Class names unchanged,
           so dark-mode selectors keep matching. */
        amber: {50:"#FEFCE8",100:"#FEF9C3",200:"#FEF08A",300:"#E8C874",400:"#D4AF37",500:"#C9A227",600:"#CA8A04",700:"#A16207",800:"#854D0E",900:"#713F12"},
        rose: {50:"#FEF2F2",100:"#FEE2E2",200:"#FECACA",300:"#FCA5A5",400:"#F87171",500:"#EF4444",600:"#DC2626",700:"#B91C1C",800:"#991B1B",900:"#7F1D1D"},
        pink: {50:"#FEFCE8",100:"#FEF9C3",200:"#FEF08A",300:"#E8C874",400:"#D4AF37",500:"#C9A227",600:"#CA8A04",700:"#A16207",800:"#854D0E",900:"#713F12"},
        sky: {50:"#EAF4FF",100:"#D6EBFF",200:"#BFE0FF",300:"#5CB3FF",400:"#1E9BFF",500:"#008CFF",600:"#0072E6",700:"#0066CC",800:"#005CB8",900:"#004A94"},
        blue: {50:"#EAF4FF",100:"#D6EBFF",200:"#BFE0FF",300:"#5CB3FF",400:"#1E9BFF",500:"#008CFF",600:"#0072E6",700:"#0066CC",800:"#005CB8",900:"#004A94"},
        emerald: {50:"#ECFDF5",100:"#D1FAE5",200:"#A7F3D0",300:"#6EE7B7",400:"#34D399",500:"#10B981",600:"#059669",700:"#047857",800:"#065F46",900:"#064E3B"},
        slate: {50:"#F3F6FB",100:"#EBF0F7",200:"#DDE5F0",300:"#C3CFE0",400:"#94A3B8",500:"#64748B",600:"#475569",700:"#334155",800:"#12305F",900:"#0B1F3F"},
      },
    },
  },
  plugins: [],
};
