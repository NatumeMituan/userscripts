# ChatGPT Table of Contents (Tampermonkey Userscript)

An interactive, theme-aware Table of Contents (TOC) sidebar for ChatGPT web chat pages (`chatgpt.com` and `chat.openai.com`).

## Features

- **Native ChatGPT Look & Feel**: Frameless, flat rail matching ChatGPT's exact typography, spacing, and monochrome light/dark palette (no floating card overlay or drop shadow in wide viewports; automatically adds a subtle canvas surface only on narrow screens).
- **Configurable Left / Right Dock**: Defaults to the left gutter beside ChatGPT's sidebar (automatically gliding when ChatGPT's sidebar opens/closes), with a one-click header toggle or `Alt+Shift+L` to move between Left and Right (persisted in `localStorage`).
- **Full Virtualized Long-History Support**: Reads all turns and headings directly from ChatGPT's conversation virtualizer (so off-screen/unmounted turns appear immediately without scrolling) and performs two-stage jump scrolling to mount and align distant targets cleanly.
- **Prompts & Assistant Headings**: Lists every user prompt (numbered) alongside nested markdown headings (`h1`–`h4`) with a subtle hairline outline guide.
- **Jump + Flash Highlight & Live Scrollspy**: Click any item to jump to it (clearing ChatGPT's sticky header) with a brief neutral highlight pulse; scrolling updates the active item automatically across both mounted and virtualized turns.
- **Scrollable List & Controls**: Independently scrollable TOC list (`overscroll-behavior: contain`), subheading toggle (`H1`), live keyword filter, collapsible toggle (`Alt+Shift+T`), and `Top`/`Bottom` buttons.
- **Auto Theme Sync & SPA Support**: Automatically matches ChatGPT's Light/Dark modes, updates seamlessly when switching chats or streaming, and hides automatically on the empty New Chat page.
- **Trusted Types Safe**: Uses pure DOM APIs (no `innerHTML`).

## Installation

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Click to install directly: [Install chatgpt-toc.user.js](https://raw.githubusercontent.com/NatumeMituan/userscripts/main/chatgpt-toc/chatgpt-toc.user.js) (or paste `chatgpt-toc.user.js` into a new Tampermonkey script).
3. Reload any `https://chatgpt.com/` conversation tab.

## Shortcuts

- `Alt+Shift+T` — Collapse / expand Table of Contents
- `Alt+Shift+L` — Switch dock side between Left and Right
