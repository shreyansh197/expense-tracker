# App icon — source for Icon Composer

Apple's current icon format is a layered `.icon` file made in Icon Composer
(free, needs a Mac on macOS 26.4 or later). These are the pieces to drop in.

| File | What it is |
|---|---|
| `layer-1-days-to-come.svg` | The dotted part of the ring. Bottom foreground layer. |
| `layer-2-month-so-far.svg` | The solid arc. Middle layer. |
| `layer-3-today.svg` | Today's dot. Top layer. |
| `icon-1024-flat.png` | The whole icon, 1024×1024, square, no transparency. The fallback if you skip Icon Composer, and the App Store marketing image. |

## In Icon Composer

1. New icon. Background: solid fill `#16150F`. Do not import a background image.
2. Drag the three SVGs in, in the order above.
3. Leave the corners alone — the layers are square on purpose; iOS cuts the
   rounded shape itself. Pre-rounded corners make the edges jagged.
4. Today's dot sits over the end of the arc. In the flat icon a dark outline
   separates them; in Icon Composer give the top layer a shadow instead, or
   put it in its own group, so the glass effect draws the separation.
5. Check the Dark and Mono previews. The mark is one colour on one colour,
   so both should read without changes; for Dark, keep the background.
6. Export the `.icon` file and add it to the Xcode project as the app icon.

Rules this icon already follows: no text, no photo, no screenshot of the
app, one simple idea (the month as a ring), same mark as in the app, and no
SF Symbols (Apple does not allow them in app icons).
