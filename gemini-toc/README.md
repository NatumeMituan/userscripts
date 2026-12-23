# Gemini Table of Contents

An interactive, theme-aware Table of Contents sidebar for Google Gemini web chat pages (`gemini.google.com`).

## Features

- **Native Gemini Look & Feel**: Frameless, flat rail using Gemini's `Google Sans Flex` typography and Material 3 light/dark monochrome palette (automatically switches to a subtle elevated surface only on narrow screens, clearing Gemini's bottom prompt box).
- **Configurable Left / Right Dock**: Defaults to the left gutter beside Gemini's sidebar (automatically gliding when the sidebar opens/closes or Canvas resizes the pane), with a one-click header toggle or `Alt+Shift+L` to move between Left and Right (persisted in `localStorage`).
- **Prompts & Assistant Headings**: Lists every user prompt (numbered, clean text without screen-reader labels) alongside nested markdown headings (`h1`–`h4`) with a subtle hairline outline guide. Excludes collapsed/expanded `model-thoughts` and code blocks.
- **Lazy-History & `content-visibility` Aware**: Reads off-screen turn text safely via `textContent` and keys items by Gemini's stable turn IDs so active state holds steady when scrolling to the top triggers older turns to load. Uses iterative jump alignment to compensate for `content-visibility: auto` height changes.
- **Jump + Flash Highlight & Live Scrollspy**: Click any item to jump to it (clearing Gemini's top chrome) with a brief neutral highlight pulse; scrolling updates the active item automatically.
- **Scrollable List & Controls**: Independently scrollable TOC list (`overscroll-behavior: contain`), subheading toggle (`H1`), live keyword filter, collapsible toggle (`Alt+Shift+T`), and `Top`/`Bottom` buttons.
- **Auto Theme Sync & SPA Support**: Automatically matches Gemini's Light/Dark modes (`body.light-theme` / `body.dark-theme`), supports multi-account paths (`/u/<n>/app/...`), updates seamlessly when switching chats or streaming, and hides automatically on the empty New Chat page.
- **Trusted Types Safe**: Uses pure DOM APIs (no `innerHTML`).

## Installation

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Click to install directly: [Install gemini-toc.user.js](https://raw.githubusercontent.com/NatumeMituan/userscripts/main/gemini-toc/gemini-toc.user.js) (or paste `gemini-toc.user.js` into a new Tampermonkey script).
3. Reload any `https://gemini.google.com/` conversation tab.

## Shortcuts

- `Alt+Shift+T` — Collapse / expand Table of Contents
- `Alt+Shift+L` — Switch dock side between Left and Right
