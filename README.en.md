<div align="center">

<img src="docs/img/banner.png" alt="Focoruja: study on YouTube without getting lost on YouTube" width="100%">

<br><br>

**A browser extension that puts your lessons where the feed used to be.**

[![License](https://img.shields.io/github/license/nando0x/focoruja?label=license&color=FFB31A&labelColor=1E2547)](LICENSE)
[![Version](https://img.shields.io/github/v/release/nando0x/focoruja?label=version&color=FFB31A&labelColor=1E2547)](https://github.com/nando0x/focoruja/releases/latest)
[![CI](https://github.com/nando0x/focoruja/actions/workflows/ci.yml/badge.svg)](https://github.com/nando0x/focoruja/actions/workflows/ci.yml)

[Install](#install) · [Get started](#get-started-in-1-minute) · [Privacy](#privacy) · [Contribute](#contribute) · [Português](README.md)

<br>

<img src="docs/img/painel.png" alt="YouTube home page with the Focoruja dashboard: current lesson, daily goal and modules" width="880">

</div>

> [!NOTE]
> **The interface is only in Brazilian Portuguese for now.** Translations are welcome: see the [roadmap](ROADMAP.md). Button names below are shown as they appear on screen.

The name joins *foco* (focus) and *coruja* (owl).

## Why

YouTube has great lessons. It also has everything that makes you forget you came to study.

Focoruja replaces the home feed with your own modules, remembers where you stopped and keeps your notes at the right minute of the video. You stay on YouTube, with the same videos.

You pick ready-made tracks (programming, web, math and statistics, with lessons in Portuguese) or build your own from the videos and playlists you choose. Nothing is added unless you ask.

## What it does

**On the dashboard**

- Shows your current lesson, daily goal and study streak
- Groups videos and playlists into modules, and modules into tracks
- Edits, archives and deletes one module or several at once, with undo
- Estimates when you will finish each module, at your pace
- Tells you when the channels in your modules publish a new video
- Hides Shorts, comments, recommendations and end screens; each one can be turned on or off

**During a lesson**

- Resumes where you stopped and remembers the speed of each module
- Marks the lesson as done and opens the next one
- Cleans up the video page and keeps the lesson panel beside it
- After some time on videos outside your modules, pauses and asks if you want to go back

<p align="center"><img src="docs/img/aula.png" alt="Video page with the lesson panel: lesson list, progress and notes" width="760"></p>

**In your notes**

- Saves each note at its minute in the video; click the time to go back there
- Copies the caption line that is on screen
- Brings each note back after 1, 7 and 30 days for review
- Exports everything as Markdown

<p align="center"><img src="docs/img/anotacoes.png" alt="Notes tab, with search and the minute of each note" width="760"></p>

**Keeping the pace**

- **Só 10 minutos** (just 10 minutes), for days when you don't feel like it
- One day off every 7 days does not break your streak
- A year calendar and 12 achievements, all tied to real study

<p align="center"><img src="docs/img/conquistas.png" alt="Study achievements: lessons, modules, hours, notes and reviews" width="760"></p>

## Install

Works on Brave, Chrome and Chromium-based browsers, on desktop. It is not on the Chrome Web Store yet.

1. Download `focoruja-<version>.zip` from the [latest release](https://github.com/nando0x/focoruja/releases/latest)
2. Unzip it into a folder that will stay put, such as `Documents/focoruja`
3. Open `brave://extensions` or `chrome://extensions` and turn on **Developer mode**
4. Click **Load unpacked** and pick the folder (the one with `manifest.json`)
5. Open or reload [youtube.com](https://www.youtube.com/)

> [!IMPORTANT]
> **Don't delete or move the folder.** The browser identifies the extension by its folder path, and your data is tied to it. From another path, Focoruja opens empty. Removing the extension erases the data.

**Backup.** On the dashboard, open **Ajustes** (settings) and click **Fazer backup** (back up). To recover it, use **Restaurar backup** on the same screen. Do this before moving the folder or changing computers.

Focoruja also saves a copy by itself on days when something changed, in `Downloads/Focoruja`. Brave needs one more step: turn off "Ask where to save each file before downloading" in `brave://settings/downloads` and click **Ligar agora** (turn on now) in the settings.

**Update.** Unzip the new version over the old one, in the same folder. The extension reloads itself in about 1 minute, and your data stays.

## Get started in 1 minute

1. Find a playlist you want to study on YouTube
2. Click **Transformar em módulo** (turn into a module). For single videos, use the **+ Estudos** button
3. Go back to the YouTube home page and click the lesson

Prefer pasting links? Click **Novo módulo** (new module) on the dashboard and paste videos, playlists or channels.

During a lesson, `N` takes a note, `Alt+→` goes to the next one and `Alt+C` marks it as done.

## Privacy

- Modules, progress and notes stay in your browser. There is no account, no server of ours and no telemetry.
- The extension only talks to YouTube and Google's image servers, to read titles, playlists, channels, thumbnails and photos.
- The code is open. Permissions and requests are listed in [PRIVACY.md](PRIVACY.md) (in Portuguese).

## Contribute

Found a bug or have an idea? [Open an issue](https://github.com/nando0x/focoruja/issues/new/choose), in Portuguese or English. To work on the code, start with [CONTRIBUTING.md](CONTRIBUTING.md) (in Portuguese): there is no build step and nothing to install. See what is next in the [ROADMAP.md](ROADMAP.md).

## License

[GPL-3.0 or later](LICENSE). You can use, study, change and share it. If you distribute a modified version, it must also be open, under the same license.

Focoruja is an independent project. It is not affiliated with, sponsored or endorsed by YouTube or Google. YouTube is a trademark of Google LLC.
