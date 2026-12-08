# PICASA Y70 · Three.js viewer

```sh
npm ci
npm run dev
npm test
npm run build

# Rebuild the published copy in docs/ (GitHub Pages serves that folder)
npx vite build --base=./ --outDir docs --emptyOutDir
```

The chair is built in meters in `chair.js`. The four pose buttons and the
scrubber show how the tablet is pulled from the side slot, raised upright, and
lowered to writing position. Clicking the visible tablet also advances the
mechanism. The seat can then be lowered; folding reverses the sequence.

The [product photos](https://www.seatorium.com/product/picasa-series-y70-model-auditorium-chair/)
and [datasheet](https://www.seatorium.com/wp-content/uploads/2025/06/Picasa-Y70-Datasheet-Seatorium%E2%84%A2.pdf)
are the references. The 970 mm overall height, 555 mm armrest-center spacing,
860 mm deployed depth, 440 mm seat height, and 650 mm tablet height follow the
published drawing. Internal hinge dimensions and intermediate motion are
reconstructions.
