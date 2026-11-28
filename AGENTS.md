## Course rules
- Code and comments in English; screen text in Brazilian Portuguese
- One route per simulation: app/<name>/page.tsx
- One spec per simulation: specs/<name>.md; follow it exactly
- Physics in lib/ (pure TypeScript), canvas and UI in components/
- Motion comes from the physics, never drawn by hand
- Three.js only where 3D helps (free-fall); 2D canvas elsewhere
- No new npm packages unless a prompt asks for one
- Conventional Commits

## Design (Tupinicode)
- Dark theme: background #071A14, surfaces #0D3B2E, text #F5F7EF
- Main green #00FF6A for highlights; secondary green #00C653
- Orange #FFB347 as a single accent per screen
- Fonts: Inter (text), JetBrains Mono (numbers, labels, code),
  Silkscreen (big titles only), all with next/font/google
- Terminal details: ">_" before section titles, blinking "_" cursor,
  cards with thin green borders and a soft glow on hover
- Footer on every page: "Feito no Tupinicode · Uma iniciativa
  Granjeando Talentos Signature"
- Readable first: comfortable sizes, good contrast
