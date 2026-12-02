export interface GcodePreview {
  modelSegments: Float32Array;
  supportSegments: Float32Array;
  modelSegmentCount: number;
  supportSegmentCount: number;
  simplified: boolean;
}

const MAX_GCODE_BYTES = 24 * 1024 * 1024;
const MAX_SEGMENTS_PER_KIND = 80_000;
const PARAMETER_PATTERN = /([XYZE])([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)/gi;

class SegmentCollector {
  private values: number[] = [];
  private sampleRate = 1;
  total = 0;

  add(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    this.total += 1;
    if (this.total % this.sampleRate !== 0) return;

    this.values.push(x1, y1, z1, x2, y2, z2);
    if (this.values.length < MAX_SEGMENTS_PER_KIND * 6) return;

    const reduced: number[] = [];
    for (let index = 0; index < this.values.length; index += 12) {
      for (let offset = 0; offset < 6; offset += 1) reduced.push(this.values[index + offset]!);
    }
    this.values = reduced;
    this.sampleRate *= 2;
  }

  get simplified(): boolean {
    return this.total > this.values.length / 6;
  }

  toFloat32Array(): Float32Array {
    return new Float32Array(this.values);
  }
}

export function buildGcodePreview(gcodeBytes: Uint8Array): GcodePreview {
  if (gcodeBytes.byteLength > MAX_GCODE_BYTES) {
    throw new Error('The sliced file is too large to prepare an interactive path preview.');
  }

  const gcode = new TextDecoder().decode(gcodeBytes);
  const model = new SegmentCollector();
  const supports = new SegmentCollector();
  let x = 0;
  let y = 0;
  let z = 0;
  let e = 0;
  let xyzAbsolute = true;
  let extrusionAbsolute = true;
  let feature = '';
  let lineStart = 0;

  while (lineStart < gcode.length) {
    const newline = gcode.indexOf('\n', lineStart);
    const lineEnd = newline < 0 ? gcode.length : newline;
    const line = gcode.slice(lineStart, lineEnd).trim();
    lineStart = newline < 0 ? gcode.length : newline + 1;
    if (!line) continue;

    const commentStart = line.indexOf(';');
    const commandText = (commentStart < 0 ? line : line.slice(0, commentStart)).trim();
    if (commentStart >= 0) {
      const featureMatch = /^TYPE:\s*(.+)$/i.exec(line.slice(commentStart + 1).trim());
      if (featureMatch) feature = featureMatch[1]!.trim().toLowerCase();
    }
    if (!commandText) continue;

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

    const fields: Record<string, number> = {};
    PARAMETER_PATTERN.lastIndex = 0;
    for (const match of commandText.matchAll(PARAMETER_PATTERN)) {
      fields[match[1]!.toUpperCase()] = Number(match[2]);
    }

    if (/^G92(?:\s|$)/i.test(commandText)) {
      if (fields.X !== undefined) x = fields.X;
      if (fields.Y !== undefined) y = fields.Y;
      if (fields.Z !== undefined) z = fields.Z;
      if (fields.E !== undefined) e = fields.E;
      continue;
    }
    if (!/^G[01](?:\s|$)/i.test(commandText)) continue;

    const nextX = xyzAbsolute ? (fields.X ?? x) : x + (fields.X ?? 0);
    const nextY = xyzAbsolute ? (fields.Y ?? y) : y + (fields.Y ?? 0);
    const nextZ = xyzAbsolute ? (fields.Z ?? z) : z + (fields.Z ?? 0);
    const nextE = fields.E === undefined ? e : extrusionAbsolute ? fields.E : e + fields.E;
    const extrusionDelta = fields.E === undefined ? 0 : extrusionAbsolute ? nextE - e : fields.E;

    if (extrusionDelta > 0.00001
      && (nextX !== x || nextY !== y || nextZ !== z)) {
      if (feature.includes('support')) {
        supports.add(x, y, z, nextX, nextY, nextZ);
      } else if (feature !== 'custom') {
        model.add(x, y, z, nextX, nextY, nextZ);
      }
    }

    x = nextX;
    y = nextY;
    z = nextZ;
    e = nextE;
  }

  if (model.total === 0) throw new Error('OrcaSlicer returned no previewable model paths.');

  return {
    modelSegments: model.toFloat32Array(),
    supportSegments: supports.toFloat32Array(),
    modelSegmentCount: model.total,
    supportSegmentCount: supports.total,
    simplified: model.simplified || supports.simplified,
  };
}
