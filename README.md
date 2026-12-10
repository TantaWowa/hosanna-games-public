# Hosanna Game Samples

Roku game examples built with [Hosanna UI and Hs2d](https://github.com/TantaWowa/hosanna-ui), including playable games, scenes, input, animation, and rendering examples.

Run and edit the games in the browser without the Hosanna compiler or a compiler license. Building the supplied Roku application requires the separately licensed Hosanna compiler, which remains proprietary and closed source.

## Browser quick start

Use Node.js **24.17.0**, npm, and Git. Clone the framework and games as sibling directories:

```sh
mkdir hosanna-workspace
cd hosanna-workspace
git clone https://github.com/TantaWowa/hosanna-ui.git hosanna-ui
git clone https://github.com/TantaWowa/hosanna-games-public.git games-samples

cd hosanna-ui
nvm use
npm ci
npm run generate

cd ../games-samples
npm ci
npm run sdk:use-local
npm run dev
```

If you do not use nvm, select Node.js 24.17.0 with your preferred version manager. If the repositories are already cloned, start with the commands inside `hosanna-ui/`.

Open **http://localhost:5180**. The development command starts code generation, Vite, and the configured debugger services. Use the arrow keys for menu navigation, Enter for OK, and Backspace for Back. Individual games provide their gameplay controls.

The browser simulator is for development. Verify game speed, remote/controller input, rendering, memory, and audio on Roku hardware before release.

## One shared framework checkout

`npm run sdk:use-local` uses HST shared-source mode to create `games-samples/hosanna-ui -> ../hosanna-ui` and maintain the framework links under `src/`, including `hosanna-game`. Run it in each new application checkout. Inspect the selection with:

```sh
npx hst config source show
```

The [UI samples](https://github.com/TantaWowa/hosanna-samples) can use that same framework:

```text
hosanna-workspace/
  hosanna-ui/
  samples/hosanna-ui -> ../hosanna-ui
  games-samples/hosanna-ui -> ../hosanna-ui
```

Framework edits are shared by both applications. The source selection, generated files, and installed dependencies remain local development state.

## Build for Roku

The supplied Roku build uses the Hosanna compiler (`hsc`) to compile TypeScript into BrightScript. Compiler access is licensed separately from this sample code.

This checkout uses the compiler selected by [hosanna.json](hosanna.json) and the version of Hosanna Tools in its lockfile. Configure that toolchain before running a production Roku build.

```sh
npm run roku:game:build:prod
```

The generated package tree is `out/roku-game/pkg/`.

For device development, configure your Roku address and developer password locally, then use `npm run roku:game:run:dev`. Keep license keys and device credentials out of commits. See the [Roku build guide](https://tantawowa.github.io/hosanna-ui/docs/environment-setup-building-for-roku) for the device workflow.

## Checks and source

```sh
npm run lint
npm test
npm run build
```

`npm run build` creates the browser build in `dist/`; it does not invoke `hsc`. Games live in `src/hosanna-game-examples/`, assets in `asset-bundles/`, and the Roku host in `src/sample-platform/roku-game/`. Shared game runtime code lives in the sibling framework's `src/hosanna-game/`.

- [Framework source](https://github.com/TantaWowa/hosanna-ui)
- [UI samples](https://github.com/TantaWowa/hosanna-samples)
- [Hs2d guide](https://tantawowa.github.io/hosanna-ui/docs/hosanna-game-hs2d)

## License

The sample code is licensed under the [MIT License](LICENSE), and the [Hosanna UI framework source](https://github.com/TantaWowa/hosanna-ui) is licensed under Apache-2.0. The Hosanna compiler remains proprietary and closed source. It is distributed and licensed separately and has its own binary license.

Bundled artwork, audio, and fonts retain their original licenses; see [Third-party notices](THIRD_PARTY_NOTICES.md) and [Font licenses](FONT_LICENSES.md) before reusing them in another application. MIT does not grant additional rights to third-party materials.
