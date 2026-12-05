# Invoice extraction spec (READ-ONLY job: never call any QuickBooks tool except transactions_search)

You get a slice number N (0-based). Fetch invoices with the QuickBooks connector tool
`mcp__Intuit_QuickBooks__transactions_search` (load its schema first with ToolSearch "select:mcp__Intuit_QuickBooks__transactions_search"):
  types ["Invoice"], include_lines true, order_by "created_at", order "asc", limit 50, offset N*50.
Do not change these parameters (the slices must not overlap). One call gives your whole slice.

For EVERY invoice returned write one JSON object, and write all of them as a JSON array to
/home/user/qb-import/extract/slice-NN.json (NN = N zero-padded to 2 digits). Use the Write tool; valid JSON only.

Invoice object:
{ "qb_id": "248", "doc": "1071", "date": "2019-12-09", "customer_id": "62", "customer": "Jackson, Austin",
  "total": 448.00, "voided": false,
  "lines": [ { "n": 1, "item": "Semen Sale", "qty": 1, "amount": 250.00, "text": "<description VERBATIM, newlines as \\n>", "events": [ ... ] } ] }

Keep EVERY line (including discounts) with its verbatim description text ("" if none). Never invent text.

events (zero or more per line; extract only what the text literally says; if unsure, still emit the event with "uncertain": true and say why in "note"):
- {"kind":"ai", "animal":"<as written, e.g. yellow tag Char / #33 / Red cow>", "tag_color":null|"yellow", "tag_number":null|"33", "color":null|"Red"|"Black"..., "breed":null|"Char", "sire":"No Worries", "date":"2019-12-07", "note":"" }   (one per cow bred; A.I. lines; a "Not A.I.'d" entry is kind "not_bred")
- {"kind":"stay", "head":2, "head_type":"cow"|"pair"|"bull"|"heifer"|"calf"|"other", "arrived":"2019-12-04", "picked_up":"2019-12-09", "note":""}   (yardage lines; arrival/pickup in the text; split into several stays if the text gives several pickup dates; use full ISO dates, infer the century 20xx and the year from the invoice date when the text omits it)
- {"kind":"shot", "drug":"Lutalyse"|"Cystorelin"|"CIDR"|"Ivermectin"|"Other:<name>", "date":"2019-12-04"|null, "head":null|3, "animal":null|"<as written>"}
- {"kind":"semen_sale", "straws":[{"sire":"Lovin 620","count":2}], "shipping_included":true|false}
- {"kind":"semen_storage", "straws":null|n, "period":"<as written>"}
- {"kind":"service", "what":"clipping|vet|preg check|ET|collection|other", "head":null|n, "date":null|"2019-12-08", "note":""}
- {"kind":"other", "note":"<short>"}
Animal identity rules: tag_color is only a color word tied to an ear tag ("yellow tag", "Green 75"); color is the coat color of the cow ("Black Heifer", "Red cow"); tag_number is the digits (or code) of the tag. Keep what you are not sure about null rather than guessing. Dates are ISO yyyy-mm-dd. A text like "10-5 to Tankerly" means tag 10-5 (keep "10-5" as tag_number).

When done, reply with ONLY: slice N, number of invoices written, sum of "total" across them, and any lines you could not interpret (qb_id:line). Do not paste the data.
