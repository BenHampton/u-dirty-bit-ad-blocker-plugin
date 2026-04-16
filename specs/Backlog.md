# U-DirtyBit — Backlog

## Static Rulesets (bigger rule cap)
Chrome limits dynamic rules to 5,000. Static rulesets declared in the manifest have a separate cap of 30,000 per ruleset (up to 50 rulesets). Pre-building a static ruleset at install time would dramatically increase blocking coverage beyond what the dynamic limit allows.

## Domain-specific Cosmetic Rules
EasyList rules like `example.com##.ad-sidebar` are currently ignored — the parser strips the domain prefix and applies cosmetic selectors globally. This can hide legitimate page elements on unrelated sites. Proper handling would scope each selector to its intended domain only.

## uBlock Origin Filter Lists
uBO maintains its own curated lists (uBlock filters, uBO Annoyances) that catch things EasyList misses — particularly anti-adblock scripts and annoyance overlays. They use the same format and would slot into the existing parser.

## Better Cosmetic Filtering
The static selectors (`[class*='ad']`, `[class*='banner']`, etc.) are broad and cause false positives — hiding non-ad elements that happen to match. Replacing these with the actual EasyList cosmetic rules (which are domain- and selector-specific) would reduce breakage on legitimate content.
