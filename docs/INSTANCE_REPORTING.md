# Instance generated item reporting


## Generated item metadata

The desktop additionally posts `/api/v1/reports/generated` every five minutes using its own project token. Items contain a SHA256 object identifier, name, project/document kind, and first/latest generation timestamps. Source code, document bodies and model responses are excluded. Retries reuse the same per-instance, per-object and per-Beijing-day identity; they never inflate the existing daily counter. Metadata names can be updated without adding to that counter.

The persistent queue retains up to 10,000 item/day records for 90 days, sends batches of 50 and processes at most 1,000 records per reporting interval. Failed batches remain pending with the existing timeout and retry backoff. Missing IPC, offline operation and reporting failures never block the generation workflow. Older daily counts cannot manufacture missing historical item details. The admin's instance detail page shows item metadata for the selected usage date.
