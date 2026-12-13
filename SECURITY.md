# Security policy

## Reporting a vulnerability

Report suspected vulnerabilities privately to **jaferm@aqionlabs.com**. Please do not open a public GitHub issue for a security report.

Include:

- A description of the issue and the impact you can demonstrate
- The file, route, or step involved
- Reproduction steps or a proof of concept that does not include live customer data
- The commit or version you tested

Do not include `HF_TOKEN`, `AGENT_INTERNAL_SECRET`, SMTP passwords, or private call transcripts in the email. If a secret was exposed, say the secret type and where it appeared, not the value.

The maintainer will acknowledge the report and work on a fix. There is no published response-time commitment and no bug-bounty program.

## Supported versions

There are no tagged releases. Security fixes land on the default branch, `main`.

## Scope notes for reporters

These behaviors are intentional and are not, by themselves, vulnerabilities:

- Client configuration, call records, transcripts, and leads are stored in the browser (`localStorage`). `HF_TOKEN` and `AGENT_INTERNAL_SECRET` stay in the server environment.
- Exported client JSON is the builder configuration. It has no API token.
- Source fetching resolves DNS, refuses private, loopback, link-local, IPv4-mapped, unspecified, and CGNAT addresses, connects to the checked address, and repeats that check on every redirect.
- Post-call summaries sit in an in-memory map until they expire. The agent posts them with the `AGENT_INTERNAL_SECRET` header.
- Email delivery uses SMTP only when `SMTP_HOST` and `EMAIL_FROM` are set. Otherwise the browser opens a mail draft.

A deployment that exposes `.env` files, or that ships `HF_TOKEN` in client code, is a misconfiguration. Rotate any credential that has been committed or shipped to a browser.
