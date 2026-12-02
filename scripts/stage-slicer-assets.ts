#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig, resolvePreset, type ConfigSchema, type RawPreset } from '../assets/js/slicer/profileResolve';
import { SLICER_PROFILES } from './slicer-profiles';

const argument = (name: string): string | undefined => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};

const origin = (argument('--origin') ?? 'https://cubbycad.com/slicer/wasm/orca').replace(/\/$/, '');
const publicDirectory = fileURLToPath(new URL('../assets/slicer/', import.meta.url));
const engineDirectory = join(publicDirectory, 'wasm', 'orca');
const profileDirectory = join(publicDirectory, 'profiles');
const engineFiles = ['slicer.mjs', 'slicer.wasm', 'slicer.data', 'version.json'] as const;
const filamentLibrary = 'OrcaFilamentLibrary';

async function get(path: string): Promise<ArrayBuffer> {
  const url = `${origin}/${path.split('/').map(encodeURIComponent).join('/')}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

async function getJson<T>(path: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await get(path))) as T;
}

type PresetList = Record<'machine_list' | 'process_list' | 'filament_list', Array<{ name: string; sub_path: string }>>;
type PresetKind = keyof PresetList;

async function loadPresetCollection(vendorId: string, kind: PresetKind): Promise<Map<string, RawPreset>> {
  const vendor = await getJson<PresetList>(`profiles/${vendorId}.json`);
  const presets = new Map<string, RawPreset>();

  async function load(name: string): Promise<void> {
    if (presets.has(name)) return;
    const entry = vendor[kind].find((item) => item.name === name);
    if (!entry) return;

    const preset = await getJson<RawPreset>(`profiles/${vendorId}/${entry.sub_path}`);
    presets.set(name, preset);
    if (typeof preset.inherits === 'string') await load(preset.inherits);
    const includes = Array.isArray(preset.include) ? preset.include : preset.include ? [preset.include] : [];
    for (const include of includes) {
      if (typeof include === 'string') await load(include);
    }
  }

  for (const profile of SLICER_PROFILES) {
    if (profile.vendor === vendorId || vendorId === filamentLibrary) {
      const presetName = kind === 'machine_list'
        ? profile.printer
        : kind === 'process_list'
          ? profile.process
          : profile.filament;
      await load(presetName);
    }
  }
  return presets;
}

mkdirSync(engineDirectory, { recursive: true });
mkdirSync(profileDirectory, { recursive: true });

const hashes: Record<string, string> = {};
for (const file of engineFiles) {
  const bytes = new Uint8Array(await get(file));
  writeFileSync(join(engineDirectory, file), bytes);
  hashes[file] = createHash('sha256').update(bytes).digest('hex');
  console.log(`Engine ${file}: ${bytes.byteLength} bytes`);
}

const version = await getJson<{ engine: string; version: string; bridge: number }>('version.json');
if (version.engine !== 'orca' || version.bridge !== 1) {
  throw new Error(`Unexpected OrcaSlicer engine metadata: ${JSON.stringify(version)}`);
}
const schema = await getJson<ConfigSchema>('schema.json');

const collections = new Map<string, Map<PresetKind, Map<string, RawPreset>>>();
async function presets(vendorId: string, kind: PresetKind): Promise<Map<string, RawPreset>> {
  const byKind = collections.get(vendorId) ?? new Map<PresetKind, Map<string, RawPreset>>();
  collections.set(vendorId, byKind);
  const cached = byKind.get(kind);
  if (cached) return cached;
  const loaded = await loadPresetCollection(vendorId, kind);
  byKind.set(kind, loaded);
  return loaded;
}

const profileIndex: Array<{ id: string; keys: number; bytes: number }> = [];
for (const profile of SLICER_PROFILES) {
  const lookup = async (kind: PresetKind) => {
    const own = await presets(profile.vendor, kind);
    const library = kind === 'filament_list' ? await presets(filamentLibrary, kind) : null;
    return (name: string): RawPreset | undefined => own.get(name) ?? library?.get(name);
  };
  const find = async (kind: PresetKind, name: string): Promise<RawPreset> => {
    const preset = (await lookup(kind))(name);
    if (!preset) throw new Error(`${profile.id}: preset "${name}" was not found`);
    return preset;
  };
  const resolve = async (kind: PresetKind, name: string) => {
    return resolvePreset(await find(kind, name), await lookup(kind), schema);
  };

  const config = resolveConfig({
    schema,
    printer: await resolve('machine_list', profile.printer),
    process: await resolve('process_list', profile.process),
    filament: await resolve('filament_list', profile.filament),
    names: { printer: profile.printer, process: profile.process, filament: profile.filament },
  });
  const body = JSON.stringify({ id: profile.id, engine: version, config });
  writeFileSync(join(profileDirectory, `${profile.id}.json`), body);
  profileIndex.push({ id: profile.id, keys: Object.keys(config).length, bytes: body.length });
  console.log(`Profile ${profile.id}: ${Object.keys(config).length} settings`);
}

writeFileSync(
  join(publicDirectory, 'engine.json'),
  `${JSON.stringify({ origin, ...version, sha256: hashes, profiles: profileIndex }, null, 2)}\n`,
);
