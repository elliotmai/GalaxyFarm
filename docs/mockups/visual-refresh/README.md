# Visual refresh mockups

Direction, not the spec. Each `*.dc.html` is one screen at 390x844 (barn boards and the ZNT tablet at 1024x768); `canvas.json` lays them out in pages.

- Sample names, numbers and the "· sample data" labels never ship.
- The inline hex colors are the palette the app already uses plus four status colors (heat, withheld, done, info). Build from tokens, never copy the hex.
- Fonts in the boards are for display only. The app keeps its own fonts and loads no web font.
- The farm name comes from the app (`useFarmName`), not the text on the boards.
- There is no Hive bar; that is a later decision.
- Our cattle go by name; customer cattle show the owner. No species icon where every animal is the same type.
- Customer portal invoices are Phase 5 and are shown only to set the look.
