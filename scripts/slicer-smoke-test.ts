#!/usr/bin/env bun
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runSlice } from '../assets/js/slicer/engine';
import { buildGcodePreview } from '../assets/js/slicer/gcode-preview';
import { packJob } from '../assets/js/slicer/job';

const readAsset = (path: string) => readFile(new URL(path, import.meta.url));

function readBinaryStl(bytes: Buffer) {
  if (bytes.byteLength < 84) throw new Error('Sample STL is too short.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangleCount = view.getUint32(80, true);
  if (84 + triangleCount * 50 !== bytes.byteLength) {
    throw new Error('Smoke test expects a binary STL sample.');
  }

  const positions = new Float32Array(triangleCount * 9);
  const indices = new Uint32Array(triangleCount * 3);
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const record = 84 + triangle * 50 + 12;
    for (let vertex = 0; vertex < 3; vertex += 1) {
      const positionIndex = triangle * 9 + vertex * 3;
      const index = triangle * 3 + vertex;
      indices[index] = index;
      for (let axis = 0; axis < 3; axis += 1) {
        const value = view.getFloat32(record + vertex * 12 + axis * 4, true);
        positions[positionIndex + axis] = value;
        bounds[axis] = Math.min(bounds[axis], value);
        bounds[axis + 3] = Math.max(bounds[axis + 3], value);
      }
    }
  }

  return {
    positions,
    indices,
    bounds: bounds as [number, number, number, number, number, number],
  };
}

const profile = JSON.parse((await readAsset('../assets/slicer/profiles/ender-3-v3-ke-pla.json')).toString());
const sample = readBinaryStl(await readAsset('../Samples/mm_n.STL'));
const engineDirectory = fileURLToPath(new URL('../assets/slicer/wasm/orca/', import.meta.url));
const wasmBytes = await readAsset('../assets/slicer/wasm/orca/slicer.wasm');
const dataBytes = await readAsset('../assets/slicer/wasm/orca/slicer.data');
const factory = (await import(pathToFileURL(`${engineDirectory}\\slicer.mjs`).href)).default;
const assets = {
  factory,
  wasm: await WebAssembly.compile(wasmBytes),
  data: dataBytes.buffer.slice(dataBytes.byteOffset, dataBytes.byteOffset + dataBytes.byteLength),
  dir: pathToFileURL(`${engineDirectory}\\`).href,
};

const cases = [
  { id: 'none', enableSupport: '0', supportType: 'normal(auto)', supportStyle: 'grid' },
  { id: 'normal', enableSupport: '1', supportType: 'normal(auto)', supportStyle: 'grid' },
  { id: 'tree-organic', enableSupport: '1', supportType: 'tree(auto)', supportStyle: 'organic' },
];

const failures: string[] = [];
for (const testCase of cases) {
  const config = {
    ...profile.config,
    enable_support: testCase.enableSupport,
    support_type: testCase.supportType,
    support_style: testCase.supportStyle,
  };
  try {
    let lastProgress = -10;
    const result = await runSlice(
      assets,
      packJob(config, sample, `AGAM smoke test (${testCase.id})`),
      (progress) => {
        if (progress.percent >= lastProgress + 10 || progress.percent === 100) {
          lastProgress = progress.percent;
          console.log(`${testCase.id}: ${progress.percent}% ${progress.message}`);
        }
      },
    );
    const stats = result.report.stats;
    if (!stats || stats.printTimeSec <= 0 || !stats.filamentG.length) {
      throw new Error(`OrcaSlicer returned incomplete statistics for ${testCase.id}.`);
    }
    const preview = buildGcodePreview(result.gcode);
    if (preview.modelSegmentCount === 0) {
      throw new Error(`The preview has no model paths for ${testCase.id}.`);
    }
    if (testCase.id === 'none' && preview.supportSegmentCount !== 0) {
      throw new Error('The preview found support paths when supports were disabled.');
    }
    if (testCase.id !== 'none' && preview.supportSegmentCount === 0) {
      throw new Error(`The preview did not find support paths for ${testCase.id}.`);
    }
    console.log(JSON.stringify({
      engine: result.engine.version,
      supportType: testCase.id,
      printTimeSec: stats.printTimeSec,
      filamentG: stats.filamentG,
      layers: stats.layers,
      modelPreviewSegments: preview.modelSegmentCount,
      supportPreviewSegments: preview.supportSegmentCount,
      previewSimplified: preview.simplified,
    }));
  } catch (error) {
    console.error(`${testCase.id}: ${error instanceof Error ? error.message : String(error)}`);
    failures.push(testCase.id);
  }
}

if (failures.length) process.exitCode = 1;
