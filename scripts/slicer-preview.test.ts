import { expect, test } from 'bun:test';
import { buildGcodePreview } from '../assets/js/slicer/gcode-preview';

test('separates support paths and handles relative extrusion moves', () => {
  const gcode = [
    'G90',
    'M82',
    'G92 E0',
    ';TYPE:Outer wall',
    'G1 X1 Y2 Z0.2 E0.5',
    ';TYPE:Support',
    'G1 X2 Y2 E1',
    'G1 E0.7 ; retract',
    'G91',
    'M83',
    'G1 X1 E0.2',
    ';TYPE:Custom',
    'G1 X100 Y100 E1',
  ].join('\n');

  const preview = buildGcodePreview(new TextEncoder().encode(gcode));

  expect(preview.modelSegmentCount).toBe(1);
  expect(preview.supportSegmentCount).toBe(2);
  expect(Array.from(preview.modelSegments, (value) => Number(value.toFixed(3))))
    .toEqual([0, 0, 0, 1, 2, 0.2]);
  expect(Array.from(preview.supportSegments, (value) => Number(value.toFixed(3)))).toEqual([
    1, 2, 0.2, 2, 2, 0.2,
    2, 2, 0.2, 3, 2, 0.2,
  ]);
});

test('rejects G-code without drawable model paths', () => {
  expect(() => buildGcodePreview(new TextEncoder().encode('G90\nG1 X1 Y1 Z0.2\n')))
    .toThrow('OrcaSlicer returned no previewable model paths.');
});
