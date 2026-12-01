# Boardwise

A free, open-source Chrome extension that turns every new tab into an infinite whiteboard with notes, to-do lists, drawing, diagrams and a timer. No account, no tracking, no paywall. Everything is stored on your device.

## Features

**Board**
- Infinite dotted canvas with pan, zoom and a minimap
- Multiple boards, with a board switcher
- Command palette (`Ctrl+K`) to search notes and tasks and run actions
- Light, dark or system theme
- Select tool with drag-to-select, Shift-click, `Ctrl+A`, resize handles on every element, and bulk delete
- Undo / redo and automatic restore points (version history)

**Notes**
- Tabbed rich text: bold, italic, underline, strikethrough, highlight, links, text color, sizes
- Type `/` for a quick format menu (heading, lists, checkbox, divider, quote)
- Voice dictation, where the browser supports it

**To-do lists**
- Tabs, priorities, due dates, daily / weekly / monthly repeat, reminders
- Today view for tasks due today and overdue
- Add a task to Google Calendar, or download an `.ics` file for any calendar

**Drawing and diagrams**
- Pen, eraser, rectangle, circle, triangle, diamond, line, arrow, free text, tables, images
- Frames that group ideas and move together with what is inside them
- Comments and a shortcuts (links) card
- Templates: mind map, Kanban, SWOT, Eisenhower matrix, Lean Canvas, PESTEL, retrospective, decision tree, AARRR, plus your own saved templates

**Focus**
- Pomodoro timer, time tracker, coin flip and tic-tac-toe

**Save and share**
- Export a board as JSON, drawings as PNG or SVG, the board as PDF
- Import boards from JSON
- Right-click selected text, a link or a page and choose **Add to Boardwise** to save it to a "Saved" note

## Install (developer mode)

1. Clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.
4. Open a new tab.

## Privacy

Boards are saved in `chrome.storage.local` on your device. Boardwise makes no network requests of its own and has no analytics. The only outgoing links are ones you click yourself, such as Google Calendar or the Google apps menu.

Permissions: `storage` and `unlimitedStorage` (save your boards), `contextMenus` (the right-click clipper).

## Not included

- Cross-device sync and password-protected share links need a server, so they are not part of this local-only version. Use JSON export and import to move boards between devices.
- Reminders appear when you open a new tab. They are not background notifications.

## Project layout

```
extension/
  manifest.json       Manifest V3
  board.html/css/js   the board, widgets, drawing, selection and storage
  features.js         templates, palette, minimap, exports, extra widgets
  service-worker.js   right-click clipper
  popup.html/js       toolbar popup
```

No build step and no dependencies: plain HTML, CSS and JavaScript.

## Contributing

Issues and pull requests are welcome.

## License

MIT. See [LICENSE](LICENSE). Boardwise is an independent project and is not affiliated with any other whiteboard or new-tab extension.
