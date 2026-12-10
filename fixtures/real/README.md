# Real client messages (Round 3 testing)

This folder is for **real** client messages only, collected with permission and anonymised.
Nothing here is made up. It starts empty on purpose.

- One JSON file per message, named like `r001.json`, `r002.json`.
- Copy `TEMPLATE.json.txt` to start a new one.
- Follow `docs/REAL_WORLD_TESTING.md` for consent, anonymising and labelling.
- Run `npm run eval:real` to score BriefReady against your labels.

The labels (`expected.decisions`) must be filled in by a person **before** running the app on the
message, so the app cannot influence them.
