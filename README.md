# Monsoon Drive

**A 3D drive through Kerala that you steer by tilting your head.** It runs in the browser, with nothing to install.

### [Play it now](https://muaflah786.github.io/monsoon-drive/)

No webcam? Use the keyboard, touch or a game controller.

![The menu, a sunset drive on wet roads, the backwater bridge and the rainy night](docs/demo.gif)

[![Tests](https://github.com/muaflah786/monsoon-drive/actions/workflows/test.yml/badge.svg)](https://github.com/muaflah786/monsoon-drive/actions/workflows/test.yml) [![MIT licence](https://img.shields.io/badge/licence-MIT-0a4d35)](LICENSE)

## How to drive

| | Steer | Boost | Brake |
|---|---|---|---|
| **Head** | Tilt or turn it | Open your mouth | Raise your eyebrows |
| **Hands** | Tilt two fists like a wheel | Open both palms | |
| **Keyboard** | Left and right arrows | Up arrow | Down arrow |
| **Controller** | Left stick | Right trigger | Left trigger |
| **Touch** | Hold the left or right side | Two fingers | |

With head steering, moving your head also moves the camera, as if the screen were a window.

Drive as far as you can. Passing close to traffic builds a streak, chai fills your boost, and a coconut protects you from one crash. Three crashes end the run.

**Keys:** `C` camera, `T` time of day, `M` sound, `P` pause, `F` full screen

## What's in it

- A coast road, a town with Malayalam shop signs, a bridge over the backwaters, and a tunnel
- Golden hour, or a rainy night with tyre spray and drops on the lens
- Autos, painted lorries, buses and cars that signal and change lanes
- Chase, close and bumper cameras
- A garage with eight paint colours, saved records, and settings for graphics, sound and steering
- Challenge links, so a friend can try to beat your score

| | |
|---|---|
| ![Crossing the backwater bridge at sunset](docs/bridge.jpg) | ![Driving through rain at night](docs/night.jpg) |

## Privacy

Face and hand tracking run on your device. Your camera picture is never uploaded or saved, and the camera only starts if you choose head or hand steering.

The page's security policy also blocks requests to every other website. That matters, because the tracking library tries to send usage logs to Google. You may see those blocked attempts in the browser console. The tests check that the game contacts no other site.

## Run it offline

You need [Node.js](https://nodejs.org) 18 or newer. The built game and the tracking models are included, so there is nothing else to install.

```sh
git clone https://github.com/muaflah786/monsoon-drive
cd monsoon-drive
npm start
```

Then open http://localhost:7781. On Windows you can double-click `Start-MonsoonDrive.cmd` instead.

## How it works

There are no downloaded 3D models, photos or sound files. The cars, palms, shops, sky, music and engine are all made by code.

- **Wet road:** everything is drawn a second time, upside down, under a slightly see-through road. This costs far less than real reflections.
- **Curves and hills:** the road is straight underneath, and a shader bends the whole world.
- **Cars:** a smooth skin is stretched over a row of cross-sections, with separate paint, glass and rubber surfaces.
- **Steering:** [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/guide) runs in a separate thread, so tracking doesn't hold up the drawing.
- **Fair traffic:** a simulated driver plays 60 full games in the tests to check that the road is never completely blocked.
- **Smoothness:** on slower computers the game lowers its own resolution.

| File | What it does |
|---|---|
| [`src/rules.js`](src/rules.js) | Driving, traffic and scoring, with no graphics |
| [`src/world.js`](src/world.js) | Lighting, road, weather and cameras |
| [`src/car.js`](src/car.js), [`src/models.js`](src/models.js) | Cars and scenery |
| [`src/hands.js`](src/hands.js) | Head and hand steering |
| [`src/sound.js`](src/sound.js) | Engine, rain and music |
| [`src/main.js`](src/main.js) | Menus, controls and the game loop |

## Change it

```sh
npm install
npm run build
npm test
```

The tests need Chrome. Set `CHROME` to its path, or run `npx playwright-core install chromium` first.

Ideas and bug reports are welcome in [Issues](https://github.com/muaflah786/monsoon-drive/issues).

## Tips

- For head steering, sit facing the screen with light on your face. Straight ahead is wherever your head is when the countdown starts.
- If it runs slowly, choose **Fast** under Settings, Graphics.
- I test it in Chrome on Windows.

## Credits

[three.js](https://threejs.org) draws the 3D, and [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/guide) finds faces and hands. Built with [Claude Code](https://claude.com/claude-code).

[MIT licence](LICENSE). MediaPipe keeps its own licence, in [`public/vendor`](public/vendor).
