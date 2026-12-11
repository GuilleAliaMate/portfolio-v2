# Portfolio v2

Developer portfolio, in two screens.

1. **Intro.** A live WebGL black hole (a gravitational lensing shader plus a Blender-designed disk of orbs) drawn as a 1-bit halftone dot picture, with a headline over it. Drag to orbit it, click or tap to fall in. The explosion ends on black.
2. **After the explosion.** The sculpture's head, dotted and in front, with a wall of code characters behind it that waves roll out across from the head and that glows under the pointer. Around the words about / skills / projects / blog, 30 tech icons circle like a tornado, and a big marquee runs along the bottom, behind the head.

Built with Next.js 16 (App Router), React 19, TypeScript and Tailwind CSS 4. No runtime dependencies besides Next and React.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
npm run start    # serve the production build
```

Needs Node 20.9 or newer.

Handy address options while working: `/?showcase` skips the intro, `/?quality=0|1|2` pins the black hole's quality level, `/?hole=lensing` uses the shader without the orb model.

## Phones

Touch screens start the black hole in its lightest version. On the second screen a phone gets the same picture in a lighter form: the wall still animates but is capped at 30 frames per second and has no pointer glow, there is no blur or mask on the big pictures, and there are fewer starting-position searches for the icons.

## Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel choose **Add New → Project**, import the repository and keep the defaults (Framework: Next.js, build command `next build`).
3. Deploy. There are no environment variables to set.

The fonts (LINE Seed JP, Instrument Serif, Lusitana, Geist Mono) are fetched from Google Fonts at build time and served from your own domain.

## Where things are

- `app/` routing only; `modules/landing/` is the landing feature (components, hooks, constants, services, mappers, types).
- `modules/landing/constants/headlineWords.ts` the words that cycle in the headline.
- `modules/landing/constants/showcase.ts` the icons, the four section words and the marquee text of the second screen.
- `modules/landing/constants/blackHoleShader.ts` the lensing shader and the sky.
- `modules/landing/hooks/useIconSwirl.ts` the icon tornado.
- `components/ascii/` the dot and character renderers (`DotMatrix`, `DotImage`, `CharField`); `hooks/` and `lib/` are shared helpers.
- `public/models/black-hole-orbs.glb` and `public/textures/bh-particles.png` are generated from `design/` (Blender scripts and the `.blend` source). The icon images are in `public/images/icons/`.
