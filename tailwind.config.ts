import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#080b10",
        panel: "#0e131b",
        line: "#202936",
        muted: "#8793a3",
        accent: "#8bf0cf",
      },
    },
  },
  plugins: [],
};

export default config;
