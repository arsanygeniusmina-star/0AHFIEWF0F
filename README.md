# Arsear Project Atlas

A zero-dependency Manifest V3 Chrome new-tab extension and static Vercel preview for browsing your Vercel projects and GitHub repositories in one liquid-glass gallery.

## What it does

- Replaces the new-tab page with an animated project gallery.
- Shows Vercel projects and GitHub repositories in separate top-level views.
- Refreshes data live from the Vercel and GitHub REST APIs.
- Supports private repositories and private Vercel projects with optional read-only API tokens.
- Lets you add, edit, hide, restore, and search gallery entries.
- Stores settings and tokens locally in the browser. No token is sent to this project's hosting server.
- Includes an online preview when deployed to Vercel.

## Install in Chrome

1. Download the extension ZIP from the project release / ChatGPT delivery.
2. Extract the ZIP into a folder.
3. Open `chrome://extensions`.
4. Enable **Developer mode**.
5. Choose **Load unpacked** and select the extracted folder.
6. Open a new tab to see Project Atlas. Click the extension icon to open the dashboard in another tab.

## Connect Vercel

1. Open **Settings** in Project Atlas.
2. Create a Vercel API token from [Vercel Account Tokens](https://vercel.com/account/tokens).
3. Paste the token into **Vercel API token**.
4. Keep the team ID / slug set to the Arsear team, or edit it for another team.
5. Save and press **Sync**.

The token is used only by the extension to call Vercel's API directly. It is stored in Chrome local storage and is not uploaded to this repository or Vercel hosting.

## Connect GitHub

Public repositories for `arsanygeniusmina-star` load automatically without a token. To include private repositories:

1. Create a fine-grained personal access token in [GitHub Settings](https://github.com/settings/personal-access-tokens).
2. Select only the repositories you want to show.
3. Give it **Metadata: read-only** access (the minimum needed to list repository metadata).
4. Paste it into **GitHub read-only token** in Project Atlas Settings.

The token stays in local browser storage and is not sent to this project's hosting server.

## Gallery management

- **Edit** changes the card's local display name, description, and destination.
- **Remove** hides a connected Vercel project or GitHub repository from this gallery only. It does not delete the actual project or repository.
- Manually added cards can be removed from the local gallery.
- Hidden entries can be restored in Settings.

## Free architecture

No database, paid API, external UI framework, analytics, or image/video generation is required. The dashboard is static HTML, CSS, and JavaScript. Vercel's Hobby plan can host the static preview; the extension talks directly to the provider APIs.

## Files

- `manifest.json` — Chrome Manifest V3 configuration
- `index.html` — dashboard shell and Vercel static entry point
- `styles.css` — liquid-glass design system, motion, responsive layouts
- `app.js` — live API integration and gallery interactions
- `background.js` — toolbar action opens the dashboard\n- `api/vercel.js` and `api/github.js` — same-origin API pass-through for the hosted website

## Privacy note

API tokens are kept in local browser storage. The app does not send them to any server controlled by this repository. Only direct requests to `api.vercel.com` and `api.github.com` use them. Do not share your exported browser profile or token-bearing screenshots.
