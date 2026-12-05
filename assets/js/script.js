import { PRICING, formatEstimatedCost } from './pricing-config.js';

let THREE;
let OrbitControls;
let STLLoader;
let OBJLoader;

const form = document.getElementById('slicerForm');
const jobNameInput = document.getElementById('jobName');
const modelFileInput = document.getElementById('modelFile');
const infillPercentInput = document.getElementById('infillPercent');
const wallCountInput = document.getElementById('wallCount');
const materialTypeInput = document.getElementById('materialType');
const modelColorInput = document.getElementById('modelColor');
const supportTypeInput = document.getElementById('supportType');
const resetBtn = document.getElementById('resetBtn');
const fitViewBtn = document.getElementById('fitViewBtn');
const layOnFaceBtn = document.getElementById('layOnFaceBtn');
const resetOrientationBtn = document.getElementById('resetOrientationBtn');
const cancelSliceBtn = document.getElementById('cancelSliceBtn');
const slicingStatus = document.getElementById('slicingStatus');
const sliceProgress = document.getElementById('sliceProgress');
const sliceProgressText = document.getElementById('sliceProgressText');
const viewer = document.getElementById('viewer');
const viewerStatus = document.getElementById('viewerStatus');
const summaryTitle = document.getElementById('summaryTitle');
const timeDisplay = document.getElementById('timeDisplay');
const filamentDisplay = document.getElementById('filamentDisplay');
const weightDisplay = document.getElementById('weightDisplay');
const costDisplay = document.getElementById('costDisplay');
const summaryLabel = document.getElementById('summaryLabel');
const estimateNote = document.getElementById('estimateNote');
const slicePreviewBtn = document.getElementById('slicePreviewBtn');
const slicePreviewSection = document.getElementById('slicePreviewSection');
const slicePreviewViewer = document.getElementById('slicePreviewViewer');
const slicePreviewNote = document.getElementById('slicePreviewNote');

let layOnFaceMode = false;
let currentModel = null;
let currentModelMetrics = null;
let originalGeometry = null;
let originalModelFileName = '';
let viewerInitializationPromise = null;
let viewerFrame = 0;
let scene;
let camera;
let renderer;
let controls;
let resizeObserver;
let raycaster;
let pointer;
let slicerWorker = null;
let activeSliceRequestId = 0;
let nextSliceRequestId = 0;
let isSlicing = false;
let slicePreviewScene = null;
let slicePreviewCamera = null;
let slicePreviewRenderer = null;
let slicePreviewControls = null;
let slicePreviewResizeObserver = null;
let slicePreviewFrame = 0;
let slicePreviewPaths = null;
let slicePreviewGrid = null;
let latestSlicePreview = null;

const MAX_MODEL_BYTES = 96 * 1024 * 1024;
const MAX_MODEL_TRIANGLES = 1_500_000;
const DEFAULT_SPEED_PERCENT = 100;
const PROFILE_IDS = {
  PLA: 'ender-3-v3-ke-pla',
  PETG: 'ender-3-v3-ke-petg',
  ABS: 'ender-3-v3-ke-abs',
  TPU: 'ender-3-v3-ke-tpu',
};
const SPEED_KEYS = [
  'bridge_speed',
  'gap_infill_speed',
  'initial_layer_infill_speed',
  'initial_layer_speed',
  'initial_layer_travel_speed',
  'inner_wall_speed',
  'internal_bridge_speed',
  'internal_solid_infill_speed',
  'ironing_speed',
  'outer_wall_speed',
  'overhang_1_4_speed',
  'overhang_2_4_speed',
  'overhang_3_4_speed',
  'overhang_4_4_speed',
  'scarf_joint_speed',
  'skirt_speed',
  'small_perimeter_speed',
  'small_support_perimeter_speed',
  'slow_down_min_speed',
  'sparse_infill_speed',
  'support_interface_speed',
  'support_speed',
  'top_surface_speed',
  'travel_speed',
  'travel_speed_z',
];
const profileCache = new Map();

function formatDuration(valueInMinutes) {
  const totalMinutes = Math.max(0, Math.round(valueInMinutes));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours && minutes) return `${hours}h ${minutes}m`;
  if (hours) return `${hours}h`;
  return `${minutes}m`;
}

function initializeSlicePreviewViewer() {
  if (slicePreviewRenderer) return;

  slicePreviewScene = new THREE.Scene();
  slicePreviewScene.background = new THREE.Color(0x07141f);
  slicePreviewCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 10000);
  slicePreviewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  slicePreviewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  slicePreviewRenderer.outputColorSpace = THREE.SRGBColorSpace;
  slicePreviewViewer.appendChild(slicePreviewRenderer.domElement);
  slicePreviewControls = new OrbitControls(slicePreviewCamera, slicePreviewRenderer.domElement);
  slicePreviewControls.enableDamping = true;
  slicePreviewControls.enablePan = true;

  const resizePreview = () => {
    const width = slicePreviewViewer.clientWidth;
    const height = slicePreviewViewer.clientHeight;
    if (!width || !height) return;
    slicePreviewRenderer.setSize(width, height, false);
    slicePreviewCamera.aspect = width / height;
    slicePreviewCamera.updateProjectionMatrix();
    slicePreviewRenderer.render(slicePreviewScene, slicePreviewCamera);
  };

  slicePreviewResizeObserver = new ResizeObserver(resizePreview);
  slicePreviewResizeObserver.observe(slicePreviewViewer);
  resizePreview();
}

function disposeSlicePreviewPaths() {
  if (slicePreviewPaths) {
    slicePreviewScene.remove(slicePreviewPaths);
    slicePreviewPaths.traverse((part) => {
      if (part.geometry) part.geometry.dispose();
      if (Array.isArray(part.material)) part.material.forEach((material) => material.dispose());
      else if (part.material) part.material.dispose();
    });
    slicePreviewPaths = null;
  }
  if (slicePreviewGrid) {
    slicePreviewScene.remove(slicePreviewGrid);
    slicePreviewGrid.geometry.dispose();
    slicePreviewGrid.material.dispose();
    slicePreviewGrid = null;
  }
}

function createSlicePreviewLines(points, color) {
  if (!points.length) return null;
  for (let index = 0; index < points.length; index += 3) {
    const machineY = points[index + 1];
    points[index + 1] = points[index + 2];
    points[index + 2] = machineY;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  return new THREE.LineSegments(geometry, material);
}

function drawSlicePreview(preview) {
  initializeSlicePreviewViewer();
  disposeSlicePreviewPaths();

  const pathGroup = new THREE.Group();
  const modelLines = createSlicePreviewLines(preview.modelSegments, 0x54c9ff);
  const supportLines = createSlicePreviewLines(preview.supportSegments, 0xff9a4a);
  if (modelLines) pathGroup.add(modelLines);
  if (supportLines) pathGroup.add(supportLines);
  slicePreviewScene.add(pathGroup);
  slicePreviewPaths = pathGroup;

  const bounds = new THREE.Box3().setFromObject(pathGroup);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  slicePreviewGrid = new THREE.GridHelper(220, 22, 0x538392, 0x294451);
  slicePreviewGrid.position.set(center.x, 0, center.z);
  slicePreviewScene.add(slicePreviewGrid);

  const distance = Math.max(size.x, size.y, size.z, 1) * 2.2;
  const direction = new THREE.Vector3(1, 0.82, 1).normalize();
  slicePreviewCamera.position.copy(center).addScaledVector(direction, distance);
  slicePreviewCamera.near = Math.max(0.1, distance / 1000);
  slicePreviewCamera.far = Math.max(1000, distance * 20);
  slicePreviewCamera.updateProjectionMatrix();
  slicePreviewControls.target.copy(center);
  slicePreviewControls.update();
}

function clearSlicePreview() {
  latestSlicePreview = null;
  slicePreviewBtn.hidden = true;
  slicePreviewBtn.textContent = 'Show sliced view';
  slicePreviewBtn.setAttribute('aria-expanded', 'false');
  slicePreviewSection.hidden = true;
  slicePreviewNote.textContent = '';
  if (slicePreviewFrame) {
    cancelAnimationFrame(slicePreviewFrame);
    slicePreviewFrame = 0;
  }
  if (slicePreviewScene) disposeSlicePreviewPaths();
  if (slicePreviewRenderer && slicePreviewScene && slicePreviewCamera) {
    slicePreviewRenderer.render(slicePreviewScene, slicePreviewCamera);
  }
}

function animateSlicePreview() {
  if (slicePreviewSection.hidden || !slicePreviewRenderer || !slicePreviewScene || !slicePreviewCamera) {
    slicePreviewFrame = 0;
    return;
  }
  slicePreviewControls.update();
  slicePreviewRenderer.render(slicePreviewScene, slicePreviewCamera);
  slicePreviewFrame = requestAnimationFrame(animateSlicePreview);
}

function toggleSlicePreview() {
  if (!latestSlicePreview) return;
  if (slicePreviewSection.hidden) {
    slicePreviewSection.hidden = false;
    slicePreviewBtn.textContent = 'Hide sliced view';
    slicePreviewBtn.setAttribute('aria-expanded', 'true');
    if (!slicePreviewPaths) drawSlicePreview(latestSlicePreview);
    slicePreviewSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (!slicePreviewFrame) slicePreviewFrame = requestAnimationFrame(animateSlicePreview);
  } else {
    slicePreviewSection.hidden = true;
    slicePreviewBtn.textContent = 'Show sliced view';
    slicePreviewBtn.setAttribute('aria-expanded', 'false');
    if (slicePreviewFrame) {
      cancelAnimationFrame(slicePreviewFrame);
      slicePreviewFrame = 0;
    }
  }
}

function applyModelColor() {
  if (!currentModel) return;
  const materials = Array.isArray(currentModel.material) ? currentModel.material : [currentModel.material];
  for (const material of materials) material.color.set(modelColorInput.value);
  renderer.render(scene, camera);
}

function initViewer() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07141f);

  camera = new THREE.PerspectiveCamera(42, 1, 0.01, 1000);
  camera.position.set(7, 6, 9);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.getElementById('viewer').appendChild(renderer.domElement);
  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('click', handleViewerClick);

  const ambient = new THREE.AmbientLight(0xffffff, 1.8);
  scene.add(ambient);

  const directional = new THREE.DirectionalLight(0xffffff, 2.2);
  directional.position.set(5, 8, 6);
  scene.add(directional);

  const fill = new THREE.DirectionalLight(0x82dff5, 1.1);
  fill.position.set(-5, 4, -3);
  scene.add(fill);

  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x142a35, roughness: 0.9, side: THREE.DoubleSide })
  );
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = -0.025;
  scene.add(plate);

  const grid = new THREE.GridHelper(4.4, 22, 0x538392, 0x294451);
  grid.position.y = 0;
  scene.add(grid);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = true;
  controls.minDistance = 1;
  controls.maxDistance = 100;
  controls.addEventListener('change', scheduleViewerRender);

  const container = document.getElementById('viewer');
  const resizeViewer = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (currentModel) fitModelToView(currentModel);
    scheduleViewerRender();
  };

  resizeViewer();
  resizeObserver = new ResizeObserver(resizeViewer);
  resizeObserver.observe(container);
  window.addEventListener('resize', resizeViewer);
  scheduleViewerRender();
}

function scheduleViewerRender() {
  if (viewerFrame || !renderer) return;
  viewerFrame = requestAnimationFrame(() => {
    viewerFrame = 0;
    controls.update();
    renderer.render(scene, camera);
  });
}

async function ensureViewerInitialized() {
  if (renderer) return;
  if (!viewerInitializationPromise) {
    viewerInitializationPromise = Promise.all([
      import('three'),
      import('three/addons/controls/OrbitControls.js'),
      import('three/addons/loaders/STLLoader.js'),
      import('three/addons/loaders/OBJLoader.js'),
    ]).then(([three, orbitControls, stlLoader, objLoader]) => {
      THREE = three;
      OrbitControls = orbitControls.OrbitControls;
      STLLoader = stlLoader.STLLoader;
      OBJLoader = objLoader.OBJLoader;
      initViewer();
    });
  }

  try {
    await viewerInitializationPromise;
  } catch (error) {
    viewerInitializationPromise = null;
    throw error;
  }
}

function clearModel() {
  clearSlicePreview();
  if (currentModel) {
    scene.remove(currentModel);
    currentModel.traverse((part) => {
      if (part.geometry) part.geometry.dispose();
      if (Array.isArray(part.material)) part.material.forEach((material) => material.dispose());
      else if (part.material) part.material.dispose();
    });
    currentModel = null;
  }
  if (originalGeometry) {
    originalGeometry.dispose();
    originalGeometry = null;
  }
  originalModelFileName = '';
  currentModelMetrics = null;
  layOnFaceMode = false;
  if (layOnFaceBtn) {
    layOnFaceBtn.textContent = 'Lay on face';
    layOnFaceBtn.setAttribute('aria-pressed', 'false');
  }
  if (resetOrientationBtn) resetOrientationBtn.hidden = true;
  if (viewer) viewer.classList.remove('is-face-selecting');
  if (controls) controls.enabled = true;
  if (renderer && scene && camera) renderer.render(scene, camera);
}

function fitModelToView(model) {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const verticalFov = camera.fov * Math.PI / 180;
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
  const limitingFov = Math.min(verticalFov, horizontalFov);
  const distance = Math.max(0.1, sphere.radius) / Math.sin(limitingFov / 2) * 1.15;
  const isFlat = size.y < Math.max(size.x, size.z) * 0.12;
  const direction = isFlat
    ? new THREE.Vector3(0.2, 1, 0.2).normalize()
    : new THREE.Vector3(0.9, 0.72, 1.15).normalize();
  camera.position.copy(center).addScaledVector(direction, distance);
  controls.target.copy(center);
  camera.near = Math.max(0.01, distance / 1000);
  camera.far = Math.max(1000, distance * 20);
  camera.updateProjectionMatrix();
  controls.update();
}

function analyzeGeometry(geometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!position || position.itemSize < 3) throw new Error('The model has no 3D vertex positions.');

  const triangleCount = index ? index.count / 3 : position.count / 3;
  if (!Number.isInteger(triangleCount) || triangleCount < 1) throw new Error('The model contains no triangles.');
  if (triangleCount > MAX_MODEL_TRIANGLES) {
    throw new Error(`This model has ${triangleCount.toLocaleString()} triangles; the browser slicer limit is ${MAX_MODEL_TRIANGLES.toLocaleString()}.`);
  }

  geometry.computeBoundingBox();
  const dimensions = geometry.boundingBox.getSize(new THREE.Vector3());
  if (![dimensions.x, dimensions.y, dimensions.z].every(Number.isFinite)) {
    throw new Error('The model contains invalid dimensions.');
  }

  return { dimensions, triangleCount };
}

function placeModelOnBed(mesh) {
  const maximumDimension = Math.max(...currentModelMetrics.dimensions.toArray(), 0.001);
  mesh.rotation.set(-Math.PI / 2, 0, 0);
  mesh.scale.setScalar(3 / maximumDimension);
  mesh.position.set(0, 0, 0);
  mesh.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(mesh);
  const center = box.getCenter(new THREE.Vector3());
  mesh.position.set(-center.x, -box.min.y, -center.z);
}

function updateModelStatus(prefix = 'Model ready') {
  const dimensions = currentModelMetrics.dimensions;
  const sizeLabel = `${dimensions.x.toFixed(0)} x ${dimensions.y.toFixed(0)} x ${dimensions.z.toFixed(0)} mm`;
  viewerStatus.textContent = `${prefix} · ${sizeLabel}`;
}

function clearEstimateResult() {
  clearSlicePreview();
  summaryLabel.textContent = 'Not estimated';
  timeDisplay.textContent = '—';
  filamentDisplay.textContent = '—';
  weightDisplay.textContent = '—';
  costDisplay.textContent = '—';
  estimateNote.textContent = `Estimate only, using ${DEFAULT_SPEED_PERCENT}% of profile speed. Actual print time and cost may vary after printing.`;
}

function setModelFromGeometry(geometry, fileName) {
  clearModel();
  geometry.computeVertexNormals();
  currentModelMetrics = analyzeGeometry(geometry);
  originalGeometry = geometry.clone();
  originalModelFileName = fileName;

  const material = new THREE.MeshStandardMaterial({
    color: modelColorInput.value,
    metalness: 0.08,
    roughness: 0.52,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  placeModelOnBed(mesh);
  scene.add(mesh);
  currentModel = mesh;
  resetOrientationBtn.hidden = true;
  clearEstimateResult();
  fitModelToView(mesh);
  renderer.render(scene, camera);
  updateModelStatus();
}

function handleViewerClick(event) {
  if (!layOnFaceMode || !currentModel || isSlicing) return;

  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const [intersection] = raycaster.intersectObject(currentModel, false);
  if (!intersection?.face) {
    viewerStatus.textContent = 'Click directly on a model face to place it on the bed.';
    return;
  }

  const faceNormal = intersection.face.normal.clone().normalize();
  const rotation = new THREE.Quaternion().setFromUnitVectors(faceNormal, new THREE.Vector3(0, 0, -1));
  currentModel.geometry.applyQuaternion(rotation);
  currentModel.geometry.computeVertexNormals();
  currentModelMetrics = analyzeGeometry(currentModel.geometry);
  placeModelOnBed(currentModel);

  layOnFaceMode = false;
  controls.enabled = true;
  viewer.classList.remove('is-face-selecting');
  layOnFaceBtn.textContent = 'Lay on face';
  layOnFaceBtn.setAttribute('aria-pressed', 'false');
  resetOrientationBtn.hidden = false;
  clearEstimateResult();
  fitModelToView(currentModel);
  renderer.render(scene, camera);
  updateModelStatus('Selected face placed on bed');
}

function resetModelOrientation() {
  if (!currentModel || !originalGeometry || isSlicing) return;

  currentModel.geometry.dispose();
  currentModel.geometry = originalGeometry.clone();
  currentModel.geometry.computeVertexNormals();
  currentModelMetrics = analyzeGeometry(currentModel.geometry);
  placeModelOnBed(currentModel);
  resetOrientationBtn.hidden = true;
  clearEstimateResult();
  fitModelToView(currentModel);
  renderer.render(scene, camera);
  updateModelStatus();
}

async function handleModelFile(file) {
  if (!file) return;
  if (isSlicing) {
    viewerStatus.textContent = 'Cancel the current slice before changing the model.';
    return;
  }
  if (file.size > MAX_MODEL_BYTES) {
    viewerStatus.textContent = `This file is larger than the ${Math.round(MAX_MODEL_BYTES / 1024 / 1024)} MB browser limit.`;
    return;
  }

  const extension = file.name.split('.').pop().toLowerCase();
  if (!['stl', 'obj'].includes(extension)) {
    clearModel();
    viewerStatus.textContent = 'Unsupported file type. Choose an STL or OBJ model.';
    return;
  }

  viewerStatus.textContent = 'Loading 3D preview tools…';
  try {
    await ensureViewerInitialized();
  } catch (error) {
    console.error('Unable to load the 3D preview tools:', error);
    viewerStatus.textContent = 'Unable to load 3D preview tools. Check your connection and try again.';
    return;
  }

  const reader = new FileReader();
  viewerStatus.textContent = 'Loading model…';
  reader.onerror = () => {
    clearModel();
    viewerStatus.textContent = 'Unable to read model file';
  };

  if (extension === 'stl') {
    reader.onload = (event) => {
      try {
        const geometry = new STLLoader().parse(event.target.result);
        setModelFromGeometry(geometry, file.name);
      } catch (error) {
        viewerStatus.textContent = error instanceof Error ? `Unable to load model: ${error.message}` : 'Unable to load model.';
      }
    };
    reader.readAsArrayBuffer(file);
    return;
  }

  if (extension === 'obj') {
    reader.onload = (event) => {
      try {
        const text = event.target.result;
        const object = new OBJLoader().parse(text);
        const mesh = object.children.find((child) => child.isMesh);
        if (mesh) {
          setModelFromGeometry(mesh.geometry, file.name);
        } else {
          viewerStatus.textContent = 'OBJ model contains no mesh';
        }
      } catch (error) {
        viewerStatus.textContent = error instanceof Error ? `Unable to load model: ${error.message}` : 'Unable to load model.';
      }
    };
    reader.readAsText(file);
    return;
  }

}

function currentSettings() {
  const infill = Math.min(100, Math.max(10, Number(infillPercentInput.value) || 15));
  const walls = Math.min(10, Math.max(1, Number(wallCountInput.value) || 1));
  return { infill, walls, material: materialTypeInput.value, supportType: supportTypeInput.value };
}

function invalidateEstimateForSettingsChange() {
  if (!currentModelMetrics || isSlicing) return;
  clearEstimateResult();
  viewerStatus.textContent = 'Print settings changed. Slice again to refresh the estimate.';
}

function calculateEstimatedCost(filamentWeight, printMinutes, material) {
  const currency = PRICING.currency.trim();
  const materialCostPerKg = PRICING.materialCostPerKg[material];
  const rates = [materialCostPerKg, PRICING.printerCostPerHour, PRICING.setupFee];
  if (!currency || rates.some((rate) => !Number.isFinite(rate) || rate < 0)) return null;

  const materialCost = filamentWeight / 1000 * materialCostPerKg;
  const printerCost = printMinutes / 60 * PRICING.printerCostPerHour;
  return materialCost + printerCost + PRICING.setupFee;
}

async function loadProfile(material) {
  const profileId = PROFILE_IDS[material];
  if (!profileId) throw new Error(`No Ender-3 V3 KE profile is configured for ${material}.`);

  if (!profileCache.has(profileId)) {
    const url = new URL(`../slicer/profiles/${profileId}.json`, import.meta.url);
    const pending = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`Unable to load the ${material} profile (HTTP ${response.status}).`);
        return response.json();
      })
      .then((profile) => {
        if (profile.engine?.engine !== 'orca' || profile.engine?.bridge !== 1 || !profile.config) {
          throw new Error(`The ${material} profile does not match the installed OrcaSlicer engine.`);
        }
        return profile;
      });
    profileCache.set(profileId, pending);
  }

  try {
    return await profileCache.get(profileId);
  } catch (error) {
    profileCache.delete(profileId);
    throw error;
  }
}

function createMeshData(geometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const vertexCount = position.count;
  const positions = new Float32Array(vertexCount * 3);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    positions[vertex * 3] = position.getX(vertex);
    positions[vertex * 3 + 1] = position.getY(vertex);
    positions[vertex * 3 + 2] = position.getZ(vertex);
  }

  const indices = new Uint32Array(index ? index.count : vertexCount);
  if (index) {
    for (let item = 0; item < index.count; item += 1) indices[item] = index.getX(item);
  } else {
    for (let vertex = 0; vertex < vertexCount; vertex += 1) indices[vertex] = vertex;
  }

  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  return {
    positions,
    indices,
    bounds: [bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z],
  };
}

function createSliceConfig(profileConfig, settings) {
  const config = { ...profileConfig };
  config.wall_loops = String(settings.walls);
  config.sparse_infill_density = `${settings.infill}%`;
  config.enable_support = settings.supportType === 'none' ? '0' : '1';
  if (settings.supportType === 'tree') {
    config.support_type = 'tree(auto)';
    config.support_style = 'organic';
  } else if (settings.supportType === 'normal') {
    config.support_type = 'normal(auto)';
    config.support_style = 'grid';
  }
  const speedMultiplier = DEFAULT_SPEED_PERCENT / 100;
  for (const key of SPEED_KEYS) {
    const current = config[key];
    if (current === undefined) continue;
    const scale = (value) => {
      const numeric = Number(value);
      return Number.isFinite(numeric) ? String(numeric * speedMultiplier) : value;
    };
    config[key] = Array.isArray(current) ? current.map(scale) : scale(current);
  }
  return config;
}

function setSlicingState(active) {
  isSlicing = active;
  for (const control of form.querySelectorAll('input, select, button')) {
    control.disabled = active && control !== cancelSliceBtn;
  }
  cancelSliceBtn.hidden = !active;
  slicingStatus.hidden = !active;
}

function failSlice(requestId, message) {
  if (activeSliceRequestId !== requestId) return;
  activeSliceRequestId = 0;
  setSlicingState(false);
  summaryLabel.textContent = 'Slicing failed';
  timeDisplay.textContent = '—';
  filamentDisplay.textContent = '—';
  weightDisplay.textContent = '—';
  costDisplay.textContent = 'Unavailable';
  estimateNote.textContent = message;
  viewerStatus.textContent = 'OrcaSlicer could not complete this slice.';
}

function finishSlice(requestId, report, engine, preview, previewError, settings) {
  if (activeSliceRequestId !== requestId) return;
  const stats = report?.stats;
  if (!stats || !Number.isFinite(stats.printTimeSec) || stats.printTimeSec <= 0
    || !Array.isArray(stats.filamentMm) || !Array.isArray(stats.filamentG)) {
    failSlice(requestId, 'OrcaSlicer returned no usable print statistics. Check the model and try again.');
    return;
  }

  const filamentLength = stats.filamentMm.reduce((total, value) => total + Number(value || 0), 0);
  const filamentWeight = stats.filamentG.reduce((total, value) => total + Number(value || 0), 0);
  if (!Number.isFinite(filamentLength) || !Number.isFinite(filamentWeight)) {
    failSlice(requestId, 'OrcaSlicer returned invalid filament statistics.');
    return;
  }

  const printMinutes = stats.printTimeSec / 60;
  const estimatedCost = calculateEstimatedCost(filamentWeight, printMinutes, settings.material);
  const warnings = Array.isArray(report.warnings)
    ? report.warnings.map((warning) => warning.message).filter(Boolean)
    : [];
  const warningNote = warnings.length ? `Slicer warning: ${warnings.join(' ')} ` : '';
  const costNote = estimatedCost === null
    ? 'Set currency, material cost per kg, printer cost per hour, and setup fee in assets/js/pricing-config.js to enable cost estimates.'
    : 'Price includes sliced filament, printer time, and setup only.';
  const previewNote = previewError ? ` Toolpath preview unavailable: ${previewError}` : '';

  activeSliceRequestId = 0;
  setSlicingState(false);
  summaryLabel.textContent = `OrcaSlicer ${engine.version} · local slice`;
  timeDisplay.textContent = formatDuration(printMinutes);
  filamentDisplay.textContent = `${(filamentLength / 1000).toFixed(1)} m`;
  weightDisplay.textContent = `${filamentWeight.toFixed(1)} g`;
  costDisplay.textContent = estimatedCost === null
    ? 'Rates not set'
    : formatEstimatedCost(estimatedCost);
  const rangeNote = PRICING.currency.trim() === 'LKR'
    ? ' Above LKR 1,200, the displayed price is an approximate LKR 500-wide range (± LKR 250); confirm the final quote with AGAM.'
    : '';
  estimateNote.textContent = `Sliced on this device with the Ender-3 V3 KE 0.4 mm, 0.20 mm Standard profile at ${DEFAULT_SPEED_PERCENT}% speed. This is an approximate estimate only; actual print time and cost may vary after printing.${rangeNote} ${warningNote}${costNote}${previewNote}`;
  if (preview) {
    latestSlicePreview = preview;
    slicePreviewBtn.hidden = false;
    slicePreviewBtn.textContent = 'Show sliced view';
    slicePreviewBtn.setAttribute('aria-expanded', 'false');
    const supportLabel = settings.supportType === 'tree'
      ? 'Tree support paths'
      : settings.supportType === 'normal'
        ? 'Normal support paths'
        : 'Support paths';
    const supportSummary = preview.supportSegmentCount
      ? `${supportLabel}: ${preview.supportSegmentCount.toLocaleString()}.`
      : settings.supportType === 'none'
        ? 'No supports were configured for this slice.'
        : 'OrcaSlicer did not generate supports for this model.';
    const simplifiedNote = preview.simplified ? ' The displayed paths are simplified for browser performance.' : '';
    slicePreviewNote.textContent = `${supportSummary}${simplifiedNote}`;
  }
  viewerStatus.textContent = 'OrcaSlicer result ready';
}

async function estimatePrint() {
  const name = jobNameInput.value.trim() || 'Custom Print Job';
  if (!currentModelMetrics) {
    viewerStatus.textContent = 'Upload a valid STL or OBJ model before estimating';
    return;
  }

  if (isSlicing) return;

  const settings = currentSettings();
  const requestId = ++nextSliceRequestId;
  activeSliceRequestId = requestId;
  clearSlicePreview();
  setSlicingState(true);
  sliceProgress.value = 0;
  sliceProgressText.textContent = 'Loading the Ender-3 V3 KE profile…';
  summaryTitle.textContent = name;
  summaryLabel.textContent = 'Preparing OrcaSlicer';
  timeDisplay.textContent = '—';
  filamentDisplay.textContent = '—';
  weightDisplay.textContent = '—';
  costDisplay.textContent = 'Calculating…';
  estimateNote.textContent = 'The model remains in this browser. You can cancel the slice at any time.';

  try {
    const profile = await loadProfile(settings.material);
    if (activeSliceRequestId !== requestId) return;
    const mesh = createMeshData(currentModel.geometry);
    const config = createSliceConfig(profile.config, settings);

    if (!slicerWorker) {
      slicerWorker = new Worker(new URL('./slicer-worker.js', import.meta.url), { type: 'module' });
    }
    slicerWorker.onmessage = (event) => {
      const message = event.data;
      if (message.id !== requestId || activeSliceRequestId !== requestId) return;
      if (message.type === 'progress') {
        sliceProgress.value = Math.max(0, Math.min(100, message.percent));
        sliceProgressText.textContent = message.message || `Slicing: ${Math.round(sliceProgress.value)}%`;
      } else if (message.type === 'result') {
        finishSlice(requestId, message.report, message.engine, message.preview, message.previewError, settings);
      } else if (message.type === 'error') {
        failSlice(requestId, message.message || `OrcaSlicer failed (${message.code}).`);
      }
    };
    slicerWorker.onerror = (event) => {
      event.preventDefault();
      slicerWorker?.terminate();
      slicerWorker = null;
      failSlice(requestId, event.message || 'The browser slicer worker stopped unexpectedly.');
    };
    slicerWorker.onmessageerror = () => {
      slicerWorker?.terminate();
      slicerWorker = null;
      failSlice(requestId, 'The browser could not read the slicer response. Reload the page and try again.');
    };
    slicerWorker.postMessage({
      type: 'slice',
      id: requestId,
      config,
      mesh,
      name: originalModelFileName || name,
    }, [mesh.positions.buffer, mesh.indices.buffer]);
  } catch (error) {
    failSlice(requestId, error instanceof Error ? error.message : 'Unable to prepare the OrcaSlicer job.');
  }
}

function cancelSlice() {
  if (!isSlicing) return;
  activeSliceRequestId = 0;
  if (slicerWorker) {
    slicerWorker.terminate();
    slicerWorker = null;
  }
  setSlicingState(false);
  summaryLabel.textContent = 'Slice cancelled';
  timeDisplay.textContent = '—';
  filamentDisplay.textContent = '—';
  weightDisplay.textContent = '—';
  costDisplay.textContent = 'Unavailable';
  estimateNote.textContent = 'The slice was cancelled. Your model remains on this device.';
  viewerStatus.textContent = 'Slicing cancelled';
}

function resetForm() {
  if (isSlicing) cancelSlice();
  if (slicerWorker) {
    slicerWorker.terminate();
    slicerWorker = null;
  }
  layOnFaceMode = false;
  layOnFaceBtn.textContent = 'Lay on face';
  layOnFaceBtn.setAttribute('aria-pressed', 'false');
  resetOrientationBtn.hidden = true;
  jobNameInput.value = 'Custom Print Job';
  modelFileInput.value = '';
  infillPercentInput.value = '15';
  wallCountInput.value = '2';
  materialTypeInput.value = 'PLA';
  modelColorInput.value = '#54c9d8';
  supportTypeInput.value = 'tree';

  summaryTitle.textContent = 'Custom Print Job';
  summaryLabel.textContent = 'OrcaSlicer browser slicer';
  estimateNote.textContent = `Estimate only, using ${DEFAULT_SPEED_PERCENT}% of profile speed. Actual print time and cost may vary after printing.`;
  timeDisplay.textContent = '0h 00m';
  filamentDisplay.textContent = '0.0 m';
  weightDisplay.textContent = '0.0 g';
  costDisplay.textContent = '—';
  viewerStatus.textContent = 'Choose or drop an STL/OBJ model';
  slicingStatus.hidden = true;
  sliceProgress.value = 0;
  sliceProgressText.textContent = 'Preparing the browser slicer…';
  clearModel();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  estimatePrint();
});

modelFileInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  handleModelFile(file);
});

function enableModelDrop(target) {
  target.addEventListener('dragover', (event) => {
    event.preventDefault();
    target.classList.add('is-dragging');
  });

  target.addEventListener('dragleave', (event) => {
    if (!target.contains(event.relatedTarget)) target.classList.remove('is-dragging');
  });

  target.addEventListener('drop', (event) => {
    event.preventDefault();
    target.classList.remove('is-dragging');
    const file = event.dataTransfer?.files[0];
    if (file) handleModelFile(file);
  });
}

enableModelDrop(document.querySelector('.upload-box'));
enableModelDrop(document.querySelector('.viewer-shell'));

modelColorInput.addEventListener('input', applyModelColor);

for (const setting of [infillPercentInput, wallCountInput, materialTypeInput, supportTypeInput]) {
  setting.addEventListener('change', invalidateEstimateForSettingsChange);
}

layOnFaceBtn.addEventListener('click', () => {
  if (!currentModel) {
    viewerStatus.textContent = 'Upload a model before using Lay on face.';
    return;
  }
  if (isSlicing) return;

  layOnFaceMode = !layOnFaceMode;
  controls.enabled = !layOnFaceMode;
  viewer.classList.toggle('is-face-selecting', layOnFaceMode);
  currentModel.rotation.set(-Math.PI / 2, 0, 0);
  layOnFaceBtn.textContent = layOnFaceMode ? 'Cancel face selection' : 'Lay on face';
  layOnFaceBtn.setAttribute('aria-pressed', String(layOnFaceMode));
  viewerStatus.textContent = layOnFaceMode
    ? 'Click a model face to place it on the print bed.'
    : 'Face selection cancelled.';
  renderer.render(scene, camera);
});

resetOrientationBtn.addEventListener('click', resetModelOrientation);
cancelSliceBtn.addEventListener('click', cancelSlice);

fitViewBtn.addEventListener('click', () => {
  if (currentModel) {
    fitModelToView(currentModel);
    renderer.render(scene, camera);
  }
});

resetBtn.addEventListener('click', resetForm);
slicePreviewBtn.addEventListener('click', toggleSlicePreview);

resetForm();
