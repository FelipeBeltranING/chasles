# Contributing to chasles

_[Leer en español](CONTRIBUTING.es.md)_

Thanks for your interest. Bug reports, fixes, new functions, docs and examples are all welcome.
Issues and pull requests can be written in English or Spanish.

## The one rule: the math must be right

chasles is a math library, so a wrong sign is a real bug, even if every test is green.

- Every formula must come from a reference (see [References](README.md#references)) or be derived
  and checked. Say which one in the PR.
- Every public function is tested against **ganja.js**, which is used as the oracle in
  [`tests/ganja.ts`](tests/ganja.ts). Add the same kind of test for anything new.
- [`docs/API.md`](docs/API.md) is the specification: the basis order, the signs and what each
  function promises. If the code and the document disagree, one of them is a bug.

## Setup

You need Node.js 22 or newer.

```sh
npm ci
npm run check      # types, lint, tests and build: the same steps as CI
```

Other scripts:

| Script                            | What it does                                                              |
| --------------------------------- | ------------------------------------------------------------------------- |
| `npm test` / `npm run test:watch` | Vitest, once or in watch mode                                             |
| `npm run format`                  | Formats and fixes lint issues with Biome                                  |
| `npm run bench`                   | CPU and precision benchmarks ([`docs/BENCHMARKS.md`](docs/BENCHMARKS.md)) |

The GPU tests (`tests/gpu/`), the GPU benchmark (`bench/gpu.html`) and the website (`site/`) run in a
browser. Serve the repository root with any static server, for example
`python -m http.server 5180`, and open them from there.

## Layout

| Folder       | Contents                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `src/`       | One module per type (`motor`, `rotor`, `translator`, `point`, `line`, `plane`), plus `glsl/`, `wgsl/` and `three/` |
| `tests/`     | Vitest and fast-check property tests, compared with ganja.js                                                       |
| `tests/gpu/` | Shader tests that run on a real GPU, in the browser                                                                |
| `bench/`     | CPU, drift and GPU benchmarks                                                                                      |
| `docs/`      | The API specification and the benchmark report                                                                     |
| `site/`      | The website published on GitHub Pages, with the three.js demo in `site/demo/`; both load chasles from npm          |

## How the code is written

- **glMatrix style.** Functions take the output first, write into it and return it:
  `motor.mul(out, a, b)`. `out` may be the same array as an input.
- **No allocation in hot functions.** In the math modules only `create`, `clone` and
  `fromValues` make new arrays. Everything else writes into `out` or into module-level scratch
  arrays.
- **Any array works as `out`.** `Float32Array`, `Float64Array` and `number[]` must all work. Avoid
  shared internal helpers that write into arrays of different types: V8 deoptimizes them. Use a
  module-level `Float64Array` and copy into `out`, as `sandwichCore` does in `src/motor.ts`.
- **Conventions:** composition `mul(out, a, b)` applies `b` first; right-handed; the basis order
  of Klein / bivector.net. The README's [Conventions](README.md#conventions) and `docs/API.md` have
  the details.
- **Style:** Biome, with 2 spaces, single quotes and 100 columns. Run `npm run format`.
- The doc comments of exported functions and types are in English: editors show them, and the
  website's API reference is generated from them. Their Spanish versions are in
  `scripts/api-docs.es.json`. Other comments, test names and `docs/` are written in Spanish; keep
  new ones in Spanish if you can, English is fine too.

## Tests

- Write properties rather than single cases: fast-check generates the inputs and ganja.js gives
  the expected result.
- Results are compared with `expectClose` from [`tests/helpers.ts`](tests/helpers.ts), which allows
  float32 rounding (`TOL = 1e-4`, relative).
- Test the edge cases in section 6 of `docs/API.md`: angles of 0 and π, `M` and `-M`,
  unnormalized motors, `NaN` inputs and `out` aliasing an input.

## Performance changes

Run `npm run bench` before and after, on the same machine, and put both numbers in the PR. Laptop
timings move by up to ±30 % between runs, so only claim a speedup that is clearly bigger than that.
Explain why it is faster, or say plainly that the cause is unknown.

## Pull requests

1. Create a branch from `main` and make one change per PR.
2. Make `npm run check` pass. CI runs the same steps on Node 22 and 24.
3. If the public API changes, update `docs/API.md`, both READMEs, the Spanish text in
   `scripts/api-docs.es.json` and the `## Unreleased` section at the top of
   [`CHANGELOG.md`](CHANGELOG.md) (create it if it is missing). Then run `npm run docs:api` and
   commit the regenerated pages in `site/docs/api/` and `site/es/docs/api/`.
4. If you change an inline script in a page under `site/`, or the chasles or three.js version a
   page loads from jsDelivr, run `npm run site:security` and commit the pages. It updates each
   page's Content Security Policy and the integrity hashes of the CDN modules, and
   `npm run check` fails until they match.
5. Start each commit message with a short prefix such as `feat`, `fix`, `perf`, `docs`, `test`,
   `bench` or `build`, for example `fix(line): sign of the meet with an ideal plane`.

## Releasing (maintainers)

Releases are published by [`.github/workflows/release.yml`](.github/workflows/release.yml), with
no npm token. npm trusts that workflow and adds provenance to the package.

1. In a PR, bump `version` in `package.json` and turn `## Unreleased` in the CHANGELOG into the
   new version and date. Merge it.
2. Create a GitHub release whose tag is `v` plus that version, such as `v0.2.0`. Publishing the
   release starts the workflow. It stops if the tag and `package.json` disagree.

To try the whole process without publishing, run the workflow by hand (Actions → Release → Run
workflow). It checks and packs everything with `npm pack --dry-run`, and publishes nothing.

## Reporting a bug

Open an issue with the smallest code that shows the problem, the numbers you got and the numbers
you expected. Also give the chasles version and say whether it happened on the CPU or in a shader.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
