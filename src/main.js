import './style.css';
import * as THREE from 'three';
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js';

const container = document.querySelector('#ar-container');
const statusBadge = document.querySelector('#status-badge');
const toggleBtn = document.querySelector('#toggle-ar');
const switchBtn = document.querySelector('#switch-camera');
const cameraSelect = document.querySelector('#camera-select');

const targetSrc = `${import.meta.env.BASE_URL}targets.mind`;

const setStatus = (text, state = '') => {
  statusBadge.textContent = text;
  statusBadge.className = state ? `status-badge ${state}` : 'status-badge';
};

// Enforce inline muted autoplay attributes as soon as MindAR creates a <video>
const videoObserver = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node instanceof HTMLVideoElement) {
        node.muted = true;
        node.playsInline = true;
        node.autoplay = true;
        node.setAttribute('muted', '');
        node.setAttribute('playsinline', '');
        node.setAttribute('webkit-playsinline', '');
        node.play().catch(() => {});
      }
    }
  }
});
videoObserver.observe(container, { childList: true });

const mindarThree = new MindARThree({
  container,
  imageTargetSrc: targetSrc,
});

const { renderer, scene, camera } = mindarThree;
renderer.setClearColor(0x000000, 0);

// Basic lighting for 3D content
const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.2);
directionalLight.position.set(1, 2, 3);
scene.add(directionalLight);

// Anchor for target index 0 in public/targets.mind
const anchor = mindarThree.addAnchor(0);

// Sample 3D content attached to the image target
const targetFrame = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
  })
);
anchor.group.add(targetFrame);

const cube = new THREE.Mesh(
  new THREE.BoxGeometry(0.45, 0.45, 0.45),
  new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    roughness: 0.3,
    metalness: 0.2,
  })
);
cube.position.set(0, 0, 0.35);
anchor.group.add(cube);

function getActiveCameraInfo() {
  const video = mindarThree.video || container.querySelector('video');
  const track = video?.srcObject?.getVideoTracks?.()?.[0];
  const label = track?.label ? track.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*/i, '') : 'Camera';
  const dims = video?.videoWidth && video?.videoHeight ? `${video.videoWidth}x${video.videoHeight}` : '';
  return { video, track, label, dims };
}

function getScanningLabel() {
  const { label, dims } = getActiveCameraInfo();
  return dims ? `Scanning (${label} · ${dims})` : `Scanning (${label})`;
}

anchor.onTargetFound = () => {
  setStatus('Target found', 'tracking');
};

anchor.onTargetLost = () => {
  setStatus(getScanningLabel());
};

let isRunning = false;
const clock = new THREE.Clock();

async function ensureVideoPlayback() {
  const video = mindarThree.video || container.querySelector('video');
  if (!video) return;
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  try {
    await video.play();
  } catch {
    setStatus('Tap anywhere to start camera playback', 'error');
  }
}

async function populateCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter((d) => d.kind === 'videoinput');
    const { track } = getActiveCameraInfo();
    const activeDeviceId = track?.getSettings?.()?.deviceId || '';

    cameraSelect.innerHTML = '';
    if (videoDevices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No cameras found';
      cameraSelect.appendChild(opt);
      cameraSelect.disabled = true;
      return;
    }

    videoDevices.forEach((device, idx) => {
      const opt = document.createElement('option');
      opt.value = device.deviceId;
      opt.textContent = device.label || `Camera ${idx + 1}`;
      if (device.deviceId === activeDeviceId) {
        opt.selected = true;
      }
      cameraSelect.appendChild(opt);
    });
    cameraSelect.disabled = videoDevices.length < 1;
  } catch {
    // Ignore enumeration errors
  }
}

function cleanupFailedStart() {
  mindarThree.ui?.hideLoading();
  mindarThree.ui?.hideScanning();
  if (mindarThree.video) {
    mindarThree.video.srcObject?.getTracks?.().forEach((track) => track.stop());
    mindarThree.video.remove();
    mindarThree.video = null;
  }
}

function formatCameraError(camErr) {
  if (!camErr) return 'Camera access failed';
  switch (camErr.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera permission denied — allow camera access and tap Start AR';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera found on this device';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Camera is in use by another app or tab';
    case 'OverconstrainedError':
      return 'Requested camera constraints are not supported';
    default:
      return `${camErr.name}: ${camErr.message || 'Camera error'}`;
  }
}

async function diagnoseFailure(err) {
  if (err) {
    return err.message ? `${err.name || 'Error'}: ${err.message}` : String(err);
  }
  if (!window.isSecureContext) {
    return 'HTTPS is required for camera access';
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'Camera API is unavailable in this browser';
  }
  try {
    const res = await fetch(targetSrc, { method: 'HEAD' });
    if (!res.ok) {
      return `Failed to load targets.mind (HTTP ${res.status})`;
    }
  } catch {
    return 'Failed to fetch targets.mind';
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((track) => track.stop());
    return 'RETRY_USER_CAMERA';
  } catch (camErr) {
    return formatCameraError(camErr);
  }
}

async function startRenderLoop() {
  isRunning = true;
  toggleBtn.textContent = 'Stop AR';
  toggleBtn.disabled = false;
  switchBtn.disabled = false;
  await populateCameras();
  setStatus(getScanningLabel());

  const { video } = getActiveCameraInfo();
  if (video && video.paused) {
    setStatus('Camera paused — tap screen to resume', 'error');
  }

  renderer.setAnimationLoop(() => {
    const delta = clock.getDelta();
    cube.rotation.x += delta * 0.9;
    cube.rotation.y += delta * 1.2;
    renderer.render(scene, camera);
  });
}

async function startAR() {
  if (isRunning) return;
  toggleBtn.disabled = true;
  switchBtn.disabled = true;
  cameraSelect.disabled = true;
  setStatus('Starting camera & MindAR...');

  try {
    await mindarThree.start();
    await ensureVideoPlayback();
    await startRenderLoop();
  } catch (err) {
    console.error('Failed to start MindAR:', err);
    cleanupFailedStart();

    const reason = await diagnoseFailure(err);
    if (reason === 'RETRY_USER_CAMERA') {
      try {
        mindarThree.shouldFaceUser = true;
        await mindarThree.start();
        await ensureVideoPlayback();
        await startRenderLoop();
        return;
      } catch (retryErr) {
        console.error('Retry with user camera failed:', retryErr);
        cleanupFailedStart();
        setStatus(retryErr?.message || 'Camera failed to start', 'error');
        toggleBtn.disabled = false;
        return;
      }
    }

    toggleBtn.disabled = false;
    setStatus(reason, 'error');
  }
}

function stopAR() {
  if (!isRunning) return;
  renderer.setAnimationLoop(null);
  if (mindarThree.video?.srcObject) {
    mindarThree.stop();
  } else {
    cleanupFailedStart();
  }
  isRunning = false;
  toggleBtn.textContent = 'Start AR';
  switchBtn.disabled = true;
  cameraSelect.disabled = true;
  setStatus('Stopped');
}

toggleBtn.addEventListener('click', () => {
  if (isRunning) {
    stopAR();
  } else {
    startAR();
  }
});

switchBtn.addEventListener('click', async () => {
  if (!isRunning) return;
  stopAR();
  mindarThree.shouldFaceUser = !mindarThree.shouldFaceUser;
  mindarThree.environmentDeviceId = null;
  mindarThree.userDeviceId = null;
  await startAR();
});

cameraSelect.addEventListener('change', async () => {
  const deviceId = cameraSelect.value;
  if (!deviceId) return;
  stopAR();
  mindarThree.shouldFaceUser = false;
  mindarThree.environmentDeviceId = deviceId;
  mindarThree.userDeviceId = deviceId;
  await startAR();
});

// Resume paused video on tap for mobile browsers that require a user gesture
document.addEventListener('click', () => {
  const { video } = getActiveCameraInfo();
  if (isRunning && video && video.paused) {
    video.play().then(() => setStatus(getScanningLabel())).catch(() => {});
  }
});

// Auto-start on load
startAR();
