# TKA MINOVa UI/UX Rules

- Use `miqdadbadjuber/anti-slop` as primary filter for UI and copy changes. Use `unslop-mcp` for audit/report only; never run `unslop-mcp apply`.
- Prefer searchable, filterable tables for bank soal, peserta, sesi, nilai, and verifikasi. Do not replace long operational lists with stacks of cards.
- Apply tabular numerals to NISN, participant numbers, durations, scores, dates, and times (`font-variant-numeric: tabular-nums`).
- Limit status colors to three meanings: selesai/sah, menunggu, perlu perbaikan. Avoid rainbow badges by subject or category.
- Provide one primary action per screen or row. Put infrequent actions in a secondary menu.
- Keep light interface calm: clean neutrals with restrained dark green/emerald. No dark-mode SaaS styling, purple gradients, hero banners, or slogans.
- Protect mid-range phone performance: avoid heavy `backdrop-blur`, layered shadows, and nested cards. At narrow widths, reflow into a readable layout without pinch zoom.
- Write buttons, empty states, confirmations, and errors in concise, operational Indonesian.
- Preserve exam timers, data schemas, and grading/submission flows unless task explicitly requests changes.
