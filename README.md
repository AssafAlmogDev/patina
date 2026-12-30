<div align="center">

<img src="docs/logo.png" width="96" alt="Patina logo">

# Patina

Donations: https://payhip.com/b/HFxR2

**Anyone can make a Minecraft texture pack.**

If you can paint, or just know what looks good, you can make your own pack. Patina is a free app that takes care of the files, folders and code for you. Its code is open for anyone to read, change and share.
Works with Minecraft: Java Edition 1.7.2 to 26.4.1.

[**Download for Windows**](../../releases/latest/download/release.zip) · [All releases](../../releases)

If you like Patina, please give it a ⭐. It helps other people find it.

<img src="docs/images/paint.png" alt="Painting a pig, with the flat texture and the 3D mob side by side">

</div>

## You make it look good, Patina does the rest

Making a texture pack usually means finding the right folders, naming files exactly right and editing code. In Patina you pick something from the game, like a pig, a sword or a block, and paint it. You see it in 3D while you work, and Patina puts everything in the right place for your Minecraft version.

You don't have to start from nothing either. Every original texture is there to change, and you can undo or reset anything.

## Make your first pack

1. Download [`release.zip`](../../releases/latest/download/release.zip) and extract it anywhere.
2. Open the `Patina` folder and run `Patina.exe`. There is nothing else to install.
3. Create a project and pick your Minecraft version. Every original texture, model and sound is there, ready to change.
4. Press **Export**, then install the pack straight into Minecraft or save it as a ZIP to share.

Already have a pack? Drop its ZIP into Patina to edit it, or to move it to another Minecraft version.

Windows may warn you because the app isn't signed. Choose **More info**, then **Run anyway**.

## What you can make

### Textures
Layers, animation, mirroring and shading, with a live 3D view of blocks and mobs that you can paint on directly. On menu textures, Patina can show where the items will sit.

<img src="docs/images/inventory.png" alt="The inventory texture with item places marked">

### 3D models
Build from cubes, start from an existing item, or import a model from Blockbench or Bedrock. New cubes are ready to paint, and one button trims pieces that run into each other.

<img src="docs/images/model.png" alt="A copper crown in the 3D model editor">

Then place it by dragging it in the preview: on a head, in a hand, in the inventory, on the ground, in an item frame, or while a bow is being pulled back. You can show any other item see-through in the same spot to line yours up.

| Pulling a bow | In the inventory |
| --- | --- |
| <img src="docs/images/pull.png" alt="A bow being pulled back, seen from the player's eyes"> | <img src="docs/images/slot.png" alt="The copper crown in an inventory slot next to other items"> |

### Custom items
Add new swords, hats or tools without replacing the originals. Patina sets up the custom model data and gives you the command to get the item in the game. No mods needed.

<img src="docs/images/custom-items.png" alt="The copper crown as a custom item, with its command">

### Screen effects
Change how the whole game looks. Stack layers like in a photo editor, start from a template, or write the shader yourself with suggestions and a live preview.

| Photo editor | Code |
| --- | --- |
| <img src="docs/images/effects.png" alt="Screen effect layers and sliders"> | <img src="docs/images/effect-code.png" alt="The same effect as shader code"> |

### Sounds, fonts and languages
Replace, record or trim any sound. Add fonts and icons. Change any text in the game.

<img src="docs/images/sounds.png" alt="The sound editor">

## Questions

**Is it really free?**
Yes. There is nothing to pay for, and the packs you make are yours.

**Do I need to know how to code?**
No, and you don't need to know how pack files work either. Everything can be done by clicking, painting and dragging. If you do code, you can also edit the JSON and shaders directly, with suggestions as you type.

**Is a texture pack the same as a resource pack?**
Yes. Minecraft renamed texture packs to resource packs in 1.6, when they started to include sounds, models and text as well as textures.

**Which Minecraft versions does it support?**
Java Edition from 1.7.2 to 26.4.1. Some features depend on the version. Custom items, for example, need 1.9 or newer.

**Does it work with Bedrock Edition?**
Patina makes packs for Java Edition only. It can import Bedrock models and turn them into Java ones.

**Can I use my Blockbench models?**
Yes. Import the `.bbmodel` file and its textures come with it. Minecraft models are made of cubes, so smooth shapes and animations are left out.

**Will other players see my pack on a server?**
Only if they have it installed too, or if the server sends it to them.

**Does it run on Mac or Linux?**
The download is for Windows, and that's the only system it has been tested on. You can try [running it from source](#run-from-source) on others.

## Shortcuts

| Key | What it does |
| --- | --- |
| Right click | Erase |
| Alt + click | Pick a colour |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Ctrl + C, Ctrl + X, Ctrl + V | Copy, cut and paste model pieces, also between models |
| Shift + A | Add a cube to a model |
| Alt + drag | Drag out a copy of a model piece |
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

## License

Do whatever you want with Patina: use it, change it, share it. You don't need to give credit. There are only two rules:

- Don't say you made it.
- Don't sell it.

The packs you make with it are yours. The full text is in [LICENSE](LICENSE).

---

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft. Minecraft artwork in the screenshots belongs to Mojang.
