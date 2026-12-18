# Home landscape (archived)

The photo-style landscape and growing tree that sat behind Home. It came out on December 15, 2026,
because it looked artificial and out of place next to the rest of the app. Nothing here is built
into the app.

- `assets/tree/`: ten stages, named for the streak day each starts on (0, 1, 3, 7, 14, 30, 60,
  100, 180, 365), at 1x, 2x and 3x. They were made with an AI image generator.
- `GrowthTree.tsx`, `stages.tsx`: the component that draws the scene and fades it as you scroll.
- `encouragement.ts`: the stage names and the days they start on.
- `restore.patch`: the edits to Home, the theme, the page background and the tests.

To only look at the art, open the `@3x` images.

## Putting it back

From the repository's root:

```sh
git mv archive/home-landscape/assets/tree application/assets/tree
mkdir -p application/src/tree
git mv archive/home-landscape/GrowthTree.tsx archive/home-landscape/stages.tsx application/src/tree/
git mv archive/home-landscape/encouragement.ts application/src/domain/
git apply --3way archive/home-landscape/restore.patch
```

If Home has changed a lot since, the patch may not apply. Use it as a guide to what goes where.
Then update what mentions the tree: `README.md`, the description in `docs/APPSTORE.md`, and the
first App Store screenshot.

The tree before this one, drawn in code instead of with images, is in the history at `2c5f8b2`
under `application/src/tree/`.
