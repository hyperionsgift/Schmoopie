---
description: Start the Schmoopie local dev server and preview in browser
---

# Preview Schmoopie

1. Start the Next.js development server (runs on port `9002`; omit `--turbopack` if running in a restricted environment or path with spaces):
   ```bash
   npx next dev -p 9002
   ```
2. Open `http://localhost:9002` in the browser to preview the app.
3. Optional — start the Genkit AI developer UI in a separate terminal if testing Genkit flows directly:
   ```bash
   npm run genkit:dev
   ```
