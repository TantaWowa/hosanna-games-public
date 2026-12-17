# Hosanna Game Samples

Roku game examples built with [Hosanna UI and Hs2d](https://github.com/TantaWowa/hosanna-ui), including playable games, scenes, input, animation, and rendering examples.

The browser simulator runs without invoking the compiler. For Roku builds, npm installs the proprietary Hosanna compiler under its bundled binary license. No license key is required.

## Browser quick start

Use Node.js **24.17.0**, npm and Git. A fresh checkout uses the published SDK and compiler pinned in [package.json](package.json).

```sh
git clone https://github.com/TantaWowa/hosanna-games-public.git games-samples
cd games-samples
npm ci
npx hst sdk:install
npm run dev
```

If your checkout used the previous Git SDK installer, run `npx hst sdk:migrate --replace-existing` once after `npm ci` to migrate the old framework link. Preserve any local SDK edits before migration.

Open **http://localhost:5180**. The development command starts code generation, Vite, and the configured debugger services. Use the arrow keys for menu navigation, Enter for OK, and Backspace for Back. Individual games provide their gameplay controls.

The browser simulator is for development. Verify game speed, remote/controller input, rendering, memory, and audio on Roku hardware before release.

## One shared framework checkout

You can share a sibling [Hosanna UI checkout](https://github.com/TantaWowa/hosanna-ui) with the [UI samples](https://github.com/TantaWowa/hosanna-samples). Start in the games directory after installing its dependencies.

```sh
git clone https://github.com/TantaWowa/hosanna-ui.git ../hosanna-ui
(cd ../hosanna-ui && npm ci && npm run generate)
npm run sdk:use-local
realpath hosanna-ui
```

The local command links the sibling through npm and runs `hst sdk:install` to maintain the links under `src/`, including `hosanna-game`. It leaves the manifest and lockfile unchanged. Run `npm ci` and `npx hst sdk:install` to restore the published SDK.

## Build for Roku

Keep optional dependencies enabled during installation so npm installs the native compiler for macOS or glibc-based Linux on ARM64 or x64. Check the installed version and build the game with the selected SDK.

```sh
npx hst compiler:status
npm run generate
npm run roku:game:build
npm run roku:game:build:prod
```

The generated package tree is `out/roku-game/pkg/`.

For device development, configure your Roku address and developer password locally, then use `npm run roku:game:run:dev`. Keep device credentials out of commits. See the [Roku build guide](https://tantawowa.github.io/hosanna-ui/docs/environment-setup-building-for-roku) for the device workflow.

## Checks and source

```sh
npm run lint
npm test
npm run build
```

`npm run build` creates the browser build in `dist/`; it does not invoke `hsc`. Games live in `src/hosanna-game-examples/`, assets in `asset-bundles/`, and the Roku host in `src/sample-platform/roku-game/`. Shared game runtime code lives in the selected SDK’s `src/hosanna-game/`.

- [Framework source](https://github.com/TantaWowa/hosanna-ui)
- [UI samples](https://github.com/TantaWowa/hosanna-samples)
- [Hs2d guide](https://tantawowa.github.io/hosanna-ui/docs/hosanna-game-hs2d)

## License

The sample code is licensed under the [MIT License](LICENSE), and the [Hosanna UI framework source](https://github.com/TantaWowa/hosanna-ui) is licensed under Apache-2.0. The Hosanna compiler remains proprietary and closed source. It is distributed and licensed separately and has its own binary license.

Bundled artwork, audio, and fonts retain their original licenses; see [Third-party notices](THIRD_PARTY_NOTICES.md) and [Font licenses](FONT_LICENSES.md) before reusing them in another application. MIT does not grant additional rights to third-party materials.
