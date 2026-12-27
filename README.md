<div align="center">

<img src="docs/logo.png" width="96" alt="Patina logo">

# Patina

**Make Minecraft resource packs without fighting the files.**

Paint, model, record and code your pack in one app. Patina writes every file in the format your Minecraft version expects.

[**Download for Windows**](../../releases/latest/download/release.zip) · [All releases](../../releases)

<img src="docs/images/paint.png" alt="Painting a pig, with the flat texture and the 3D mob side by side">

</div>

## Get started

1. Download [`release.zip`](../../releases/latest/download/release.zip) and extract it anywhere.
2. Open the `Patina` folder and run `Patina.exe`. There is nothing else to install.
3. Create a project, pick your Minecraft version and change something.
4. Press **Export**, then install the pack straight into Minecraft or save it as a ZIP.

Windows may warn you because the app isn't signed. Choose **More info**, then **Run anyway**.

## What you can make

### Textures
Layers, animation, mirroring and shading, with a live 3D view of blocks and mobs that you can paint on directly. On menu textures, Patina can show where the items will sit.

<img src="docs/images/inventory.png" alt="The inventory texture with item places marked">

### 3D models
Build from cubes or start from an existing item, paint in 3D, then place it in a hand or on a head. Blockbench files can be imported.

<img src="docs/images/model.png" alt="A copper crown in the 3D model editor">

### Custom items
Give any item a new look using text, a number or a switch, and copy the command that gives it to you.

<img src="docs/images/custom-items.png" alt="The copper crown as a custom item, with its command">

### Screen effects
Stack layers like in a photo editor, start from a template, or write the shader yourself with suggestions and a live preview.

| Photo editor | Code |
| --- | --- |
| <img src="docs/images/effects.png" alt="Screen effect layers and sliders"> | <img src="docs/images/effect-code.png" alt="The same effect as shader code"> |

### Sounds, fonts and languages
Replace, record or trim any sound. Add fonts and icons. Change any text in the game.

<img src="docs/images/sounds.png" alt="The sound editor">

## Shortcuts

| Key | What it does |
| --- | --- |
| Right click | Erase |
| Alt + click | Pick a colour |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Ctrl + K | Find anything |
| ? | Show every shortcut in the texture and model editors |

## Your files

- Projects are saved in the `Patina` folder in your user folder. Only what you change is stored.
- Minecraft's original files come from your own installation, or are downloaded from Mojang. They are not included in this repository or in the download.
- Your Minecraft folder is only written to when you press Install.

## Run from source

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm start
```

| Command | What it does |
| --- | --- |
| `npm run web` | Runs without the desktop window and prints the address to open |
| `npm test` | Runs the tests. The first run may download Minecraft files from Mojang |
| `npm run release` | Builds `release/release.zip` on Windows |

| Folder | What's inside |
| --- | --- |
| `src/` | The interface and editors |
| `server/` | Projects, Minecraft versions, import and export |
| `shared/` | The rules for each Minecraft version |
| `electron/` | The desktop window |

`PATINA_HOME` changes where projects are stored. `PATINA_MINECRAFT` points to a different Minecraft folder.

---

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft. Minecraft artwork in the screenshots belongs to Mojang.
