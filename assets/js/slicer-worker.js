// assets/js/slicer/workerProtocol.ts
var STL_MAX_BYTES = 96 * 1024 * 1024;
class WebSlicerError extends Error {
  code;
  params;
  constructor(code, message, params = {}) {
    super(message);
    this.code = code;
    this.params = params;
    this.name = "WebSlicerError";
  }
}

// assets/js/slicer/assets.ts
async function fetchOk(fetcher, url) {
  let response;
  try {
    response = await fetcher(url);
  } catch (cause) {
    throw missing(url, cause instanceof Error ? cause.message : "network error");
  }
  if (!response.ok)
    throw missing(url, `HTTP ${response.status}`);
  return response;
}
async function loadEngineAssets(dir = ENGINE_DIR, fetcher = fetch, importModule = (url) => import(url)) {
  const compile = async () => {
    const url = `${dir}slicer.wasm`;
    return WebAssembly.compile(await (await fetchOk(fetcher, url)).arrayBuffer()).catch((cause) => {
      throw missing(url, cause instanceof Error ? cause.message : "invalid WebAssembly");
    });
  };
  const [factory, wasm, data] = await Promise.all([
    importModule(`${dir}slicer.mjs`).then((m) => m.default, (cause) => {
      throw missing(`${dir}slicer.mjs`, cause instanceof Error ? cause.message : "import failed");
    }),
    compile(),
    fetchOk(fetcher, `${dir}slicer.data`).then((r) => r.arrayBuffer())
  ]);
  return { factory, wasm, data, dir };
}
var ENGINE_DIR = new URL("../slicer/wasm/orca/", import.meta.url).href;
var PROFILE_DIR = new URL("../slicer/profiles/", import.meta.url).href;
var missing = (url, why) => new WebSlicerError("asset-missing", `The slicing engine could not be loaded (${why}). Check your connection and reload; if it keeps failing the site is missing ${url}.`, { url, why });

// assets/js/slicer/engine.ts
function copyOut(mod, ptr, len) {
  const p = ptr >>> 0, n = len >>> 0;
  if (!p || p + n > mod.HEAPU8.byteLength)
    throw new Error("engine returned an out-of-bounds buffer");
  return mod.HEAPU8.slice(p, p + n);
}
function u32(mod, ptr) {
  const p = ptr >>> 0;
  if (p % 4 !== 0 || p + 4 > mod.HEAPU8.byteLength)
    throw new Error("engine returned an invalid pointer");
  return mod.HEAPU32[p >>> 2] >>> 0;
}
function writeIn(mod, bytes) {
  const p = mod._malloc(Math.max(1, bytes.byteLength)) >>> 0;
  if (!p)
    throw new Error("Out of memory in the engine (malloc failed)");
  mod.HEAPU8.set(bytes, p);
  return p;
}
function allocWords(mod, words) {
  const p = mod._malloc(words * 4) >>> 0;
  if (!p)
    throw new Error("Out of memory in the engine (malloc failed)");
  mod.HEAPU32.fill(0, p >>> 2, (p >>> 2) + words);
  return p;
}
function safeFree(mod, ptr, engineOwned = false) {
  if (!ptr)
    return;
  try {
    if (engineOwned)
      mod._cs_free(ptr);
    else
      mod._free(ptr);
  } catch {
  }
}
async function instantiate(assets, onProgress) {
  const mod = await assets.factory({
    locateFile: (file) => `${assets.dir}${file}`,
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(assets.wasm, imports).then((instance) => done(instance, assets.wasm));
      return {};
    },
    getPreloadedPackage: (name) => name.endsWith(".data") ? assets.data.slice(0) : undefined,
    print: () => {
    },
    printErr: () => {
    },
    csProgress: (percent, message) => onProgress({ percent, message })
  });
  let info = null;
  try {
    info = JSON.parse(mod.UTF8ToString(mod._cs_version()));
  } catch {
  }
  const bridge = isObject(info) ? info.bridge : undefined;
  if (bridge !== BRIDGE_ABI) {
    throw new WebSlicerError("asset-missing", `The slicing engine speaks bridge ABI ${String(bridge ?? "?")}, this page needs ${BRIDGE_ABI}. Re-stage it with scripts/slicer/stage-engine.ts.`, { url: "slicer.wasm", why: `bridge ABI ${String(bridge ?? "?")}` });
  }
  return { mod, version: { version: String(info.version ?? ""), bridge: BRIDGE_ABI } };
}
async function runSlice(assets, job, onProgress) {
  const { mod, version } = await instantiate(assets, onProgress);
  const allocs = [];
  let gPtr = 0, rPtr = 0;
  try {
    const jobPtr = writeIn(mod, job.json);
    allocs.push(jobPtr);
    const blobPtr = writeIn(mod, job.blob);
    allocs.push(blobPtr);
    const outs = allocWords(mod, 4);
    allocs.push(outs);
    const rc = mod._cs_slice(jobPtr, job.json.byteLength, blobPtr, job.blob.byteLength, outs, outs + 4, outs + 8, outs + 12);
    gPtr = u32(mod, outs);
    rPtr = u32(mod, outs + 8);
    const gLen = u32(mod, outs + 4), rLen = u32(mod, outs + 12);
    let report = { ok: false, error: `The engine returned ${rc} without a report.`, warnings: [], stats: null };
    if (rPtr && rLen) {
      try {
        const parsed = JSON.parse(new TextDecoder().decode(copyOut(mod, rPtr, rLen)));
        if (isObject(parsed) && typeof parsed.ok === "boolean" && Array.isArray(parsed.warnings))
          report = parsed;
      } catch {
      }
    }
    if (rc !== 0 || !report.ok)
      throw new WebSlicerError("engine-failed", report.error ?? `Slicing failed (code ${rc}).`, { message: report.error ?? `code ${rc}` });
    if (!gPtr || !gLen)
      throw new WebSlicerError("engine-failed", "The engine produced no G-code.", { message: "no G-code" });
    return { gcode: copyOut(mod, gPtr, gLen), report, engine: version };
  } finally {
    safeFree(mod, gPtr, true);
    safeFree(mod, rPtr, true);
    for (const p of allocs)
      safeFree(mod, p);
  }
}
var BRIDGE_ABI = 1;
var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// assets/js/slicer/gcode-preview.ts
function buildGcodePreview(gcodeBytes) {
  if (gcodeBytes.byteLength > MAX_GCODE_BYTES) {
    throw new Error("The sliced file is too large to prepare an interactive path preview.");
  }
  const gcode = new TextDecoder().decode(gcodeBytes);
  const model = new SegmentCollector;
  const supports = new SegmentCollector;
  let x = 0;
  let y = 0;
  let z = 0;
  let e = 0;
  let xyzAbsolute = true;
  let extrusionAbsolute = true;
  let feature = "";
  let lineStart = 0;
  while (lineStart < gcode.length) {
    const newline = gcode.indexOf("\n", lineStart);
    const lineEnd = newline < 0 ? gcode.length : newline;
    const line = gcode.slice(lineStart, lineEnd).trim();
    lineStart = newline < 0 ? gcode.length : newline + 1;
    if (!line)
      continue;
    const commentStart = line.indexOf(";");
    const commandText = (commentStart < 0 ? line : line.slice(0, commentStart)).trim();
    if (commentStart >= 0) {
      const featureMatch = /^TYPE:\s*(.+)$/i.exec(line.slice(commentStart + 1).trim());
      if (featureMatch)
        feature = featureMatch[1].trim().toLowerCase();
    }
    if (!commandText)
      continue;
    if (/^G90(?:\s|$)/i.test(commandText)) {
      xyzAbsolute = true;
      continue;
    }
    if (/^G91(?:\s|$)/i.test(commandText)) {
      xyzAbsolute = false;
      continue;
    }
    if (/^M82(?:\s|$)/i.test(commandText)) {
      extrusionAbsolute = true;
      continue;
    }
    if (/^M83(?:\s|$)/i.test(commandText)) {
      extrusionAbsolute = false;
      continue;
    }
    const fields = {};
    PARAMETER_PATTERN.lastIndex = 0;
    for (const match of commandText.matchAll(PARAMETER_PATTERN)) {
      fields[match[1].toUpperCase()] = Number(match[2]);
    }
    if (/^G92(?:\s|$)/i.test(commandText)) {
      if (fields.X !== undefined)
        x = fields.X;
      if (fields.Y !== undefined)
        y = fields.Y;
      if (fields.Z !== undefined)
        z = fields.Z;
      if (fields.E !== undefined)
        e = fields.E;
      continue;
    }
    if (!/^G[01](?:\s|$)/i.test(commandText))
      continue;
    const nextX = xyzAbsolute ? fields.X ?? x : x + (fields.X ?? 0);
    const nextY = xyzAbsolute ? fields.Y ?? y : y + (fields.Y ?? 0);
    const nextZ = xyzAbsolute ? fields.Z ?? z : z + (fields.Z ?? 0);
    const nextE = fields.E === undefined ? e : extrusionAbsolute ? fields.E : e + fields.E;
    const extrusionDelta = fields.E === undefined ? 0 : extrusionAbsolute ? nextE - e : fields.E;
    if (extrusionDelta > 0.00001 && (nextX !== x || nextY !== y || nextZ !== z)) {
      if (feature.includes("support")) {
        supports.add(x, y, z, nextX, nextY, nextZ);
      } else if (feature !== "custom") {
        model.add(x, y, z, nextX, nextY, nextZ);
      }
    }
    x = nextX;
    y = nextY;
    z = nextZ;
    e = nextE;
  }
  if (model.total === 0)
    throw new Error("OrcaSlicer returned no previewable model paths.");
  return {
    modelSegments: model.toFloat32Array(),
    supportSegments: supports.toFloat32Array(),
    modelSegmentCount: model.total,
    supportSegmentCount: supports.total,
    simplified: model.simplified || supports.simplified
  };
}
var MAX_GCODE_BYTES = 24 * 1024 * 1024;
var MAX_SEGMENTS_PER_KIND = 80000;
var PARAMETER_PATTERN = /([XYZE])([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)/gi;

class SegmentCollector {
  values = [];
  sampleRate = 1;
  total = 0;
  add(x1, y1, z1, x2, y2, z2) {
    this.total += 1;
    if (this.total % this.sampleRate !== 0)
      return;
    this.values.push(x1, y1, z1, x2, y2, z2);
    if (this.values.length < MAX_SEGMENTS_PER_KIND * 6)
      return;
    const reduced = [];
    for (let index = 0;index < this.values.length; index += 12) {
      for (let offset = 0;offset < 6; offset += 1)
        reduced.push(this.values[index + offset]);
    }
    this.values = reduced;
    this.sampleRate *= 2;
  }
  get simplified() {
    return this.total > this.values.length / 6;
  }
  toFloat32Array() {
    return new Float32Array(this.values);
  }
}

// assets/js/slicer/job.ts
function bedBox(config) {
  const points = (Array.isArray(config.printable_area) ? config.printable_area : String(config.printable_area ?? "").split(",")).map((p) => p.split("x").map(Number)).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (points.length < 3)
    throw new WebSlicerError("unsupported-profile", "The profile has no printable area.");
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const height = Number(Array.isArray(config.printable_height) ? config.printable_height[0] : config.printable_height);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys), height: Number.isFinite(height) ? height : Infinity };
}
function checkFits(mesh, config) {
  const bed = bedBox(config);
  const [x0, y0, z0, x1, y1, z1] = mesh.bounds;
  const size = [x1 - x0, y1 - y0, z1 - z0];
  const limit = [bed.maxX - bed.minX, bed.maxY - bed.minY, bed.height];
  if (size.some((s, i) => s > limit[i])) {
    const f = (v) => v.map((n) => Number.isFinite(n) ? n.toFixed(0) : "\u221E").join(" \xD7 ");
    throw new WebSlicerError("exceeds-bed", `The model is ${f(size)} mm; this printer fits ${f(limit)} mm.`, { size: f(size), limit: f(limit) });
  }
}
function packJob(config, mesh, name) {
  checkFits(mesh, config);
  const bed = bedBox(config);
  const [x0, y0, , x1, y1] = mesh.bounds;
  const transform = COLUMN_MAJOR_IDENTITY.slice();
  transform[12] = (bed.minX + bed.maxX) / 2 - (x0 + x1) / 2;
  transform[13] = (bed.minY + bed.maxY) / 2 - (y0 + y1) / 2;
  const indexOffset = mesh.positions.byteLength;
  const blob = new Uint8Array(indexOffset + mesh.indices.byteLength);
  blob.set(new Uint8Array(mesh.positions.buffer, mesh.positions.byteOffset, mesh.positions.byteLength), 0);
  blob.set(new Uint8Array(mesh.indices.buffer, mesh.indices.byteOffset, mesh.indices.byteLength), indexOffset);
  const payload = {
    config,
    options: { validate: true, dropToBed: true },
    objects: [{
      name,
      vertexOffset: 0,
      vertexCount: mesh.positions.length / 3,
      indexOffset,
      triangleCount: mesh.indices.length / 3,
      transform,
      config: {}
    }]
  };
  return { json: new TextEncoder().encode(JSON.stringify(payload)), blob };
}
var COLUMN_MAJOR_IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// assets/js/slicer/slicer.worker.ts
function reply(message, transfer = []) {
  scope.postMessage(message, transfer);
}
async function slice(request) {
  try {
    reply({ type: "progress", id: request.id, percent: 0, message: "loading" });
    const dir = request.engineDir ?? ENGINE_DIR;
    if (assets2?.dir !== dir)
      assets2 = { dir, loaded: loadEngineAssets(dir) };
    const pending = assets2;
    pending.loaded.catch(() => {
      if (assets2 === pending)
        assets2 = null;
    });
    const loaded = await pending.loaded;
    const packed = packJob(request.config, request.mesh, request.name);
    const result = await runSlice(loaded, packed, (p) => reply({ type: "progress", id: request.id, percent: p.percent, message: p.message }));
    let preview = null;
    let previewError = null;
    reply({ type: "progress", id: request.id, percent: 100, message: "Preparing the 3D toolpath preview" });
    try {
      preview = buildGcodePreview(result.gcode);
    } catch (cause) {
      previewError = cause instanceof Error ? cause.message : String(cause);
    }
    reply({ type: "result", id: request.id, report: result.report, engine: result.engine, preview, previewError });
  } catch (cause) {
    const error = cause instanceof WebSlicerError ? cause : new WebSlicerError("engine-failed", cause instanceof Error ? cause.message : String(cause), { message: cause instanceof Error ? cause.message : String(cause) });
    reply({ type: "error", id: request.id, code: error.code, message: error.message, params: { ...error.params } });
  }
}
var scope = self;
var assets2 = null;
scope.addEventListener("message", (event) => {
  if (event.data.type === "slice")
    slice(event.data);
});
