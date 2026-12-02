# OrcaSlicer browser engine: notices and source

The AGAM website slices models in the visitor's browser. Model files are not uploaded to a server.

## Distributed components

| Component | License | Source |
|---|---|---|
| `wasm/orca/slicer.mjs`, `slicer.wasm`, `slicer.data`, and `version.json` | AGPL-3.0-or-later | OrcaSlicer WebAssembly build from [CubbySlicer](https://github.com/JoshTheDerf/cubbyslicer), based on [OrcaSlicer](https://github.com/SoftFever/OrcaSlicer) |
| `profiles/*.json` | AGPL-3.0-or-later | OrcaSlicer Creality profiles: Ender-3 V3 KE 0.4 mm machine, 0.20 mm Standard process, and CR-PLA, CR-PETG, CR-ABS, and HP-TPU filament presets |
| `js/slicer/engine.ts`, `job.ts`, `profileResolve.ts`, `slicer.worker.ts`, and `assets.ts` | AGPL-3.0-or-later | Adapted from [Cofre3D web slicer](https://github.com/bloodf/cofre3d-web-slicer) and its cited [CubbySlicer](https://github.com/JoshTheDerf/cubbyslicer) sources |
| `js/slicer/workerProtocol.ts` | MIT | Cofre3D web slicer |

The compiled single-threaded engine is OrcaSlicer 2.5.0, bridge ABI 1. Its binary assets were staged from `https://cubbycad.com/slicer/wasm/orca/`; their SHA-256 digests are recorded in `engine.json`.

The browser worker and profile resolver source are included in this website repository. The full license text is in `LICENSE-AGPL-3.0.txt`. Retain this notice, the license, and corresponding source when redistributing or deploying the slicer.
