/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        cinema: {
          bg: "#050a0e",
          card: "#0c151d",
          accent: "#14b8a6",
          gold: "#f59e0b",
        },
      },
    },
  },
  plugins: [],
};
