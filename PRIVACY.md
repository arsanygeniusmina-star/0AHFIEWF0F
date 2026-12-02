# Project Atlas privacy

Project Atlas reads repository and deployment metadata from Vercel and GitHub.

## Chrome extension

When running as a Chrome extension, optional provider tokens are stored in Chrome's local extension storage and used for direct HTTPS requests to provider APIs. Tokens are not uploaded to the Project Atlas backend.

## Hosted website

When running at the Vercel-hosted website, the browser sends a provider token over HTTPS to a same-origin Vercel API route (`/api/vercel` or `/api/github`). That route forwards the request to the relevant provider and returns metadata. It does not persist tokens or intentionally log them. Provider tokens are not configured as Vercel environment variables.

## General

The application does not include analytics, tracking pixels, remote JavaScript, or a third-party database. Use read-only tokens with the smallest scope available. Do not share token-bearing screenshots.

Removing a connected card hides it from the local gallery. It does not delete the original Vercel project or GitHub repository.
