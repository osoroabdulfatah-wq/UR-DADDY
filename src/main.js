import './style.css';
import * as THREE from 'three';
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js';

const container = document.querySelector('#ar-container');
const statusBadge = document.querySelector('#status-badge');
const toggleBtn = document.querySelector('#toggle-ar');
const switchBtn = document.querySelector('#switch-camera');

const targetSrc = `${import.meta.env.BASE_URL}targets.mind`;

const setStatus = (text, state = '') => {
  statusBadge.textContent = text;
  statusBadge.className = state ? `status-badge ${state}` : 'status-badge';
};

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

anchor.onTargetFound = () => {
  setStatus('Target found', 'tracking');
};

anchor.onTargetLost = () => {
  setStatus('Scanning for target...');
};

let isRunning = false;
const clock = new THREE.Clock();

function ensureVideoPlayback() {
  const video = mindarThree.video || container.querySelector('video');
  if (video) {
    video.muted = true;
    video.playsInline = true;
    video.play().catch(() => {});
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

function startRenderLoop() {
  isRunning = true;
  toggleBtn.textContent = 'Stop AR';
  toggleBtn.disabled = false;
  switchBtn.disabled = false;
  setStatus('Scanning for target...');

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
  setStatus('Starting camera & MindAR...');

  try {
    await mindarThree.start();
    ensureVideoPlayback();
    startRenderLoop();
  } catch (err) {
    console.error('Failed to start MindAR:', err);
    cleanupFailedStart();

    const reason = await diagnoseFailure(err);
    if (reason === 'RETRY_USER_CAMERA') {
      try {
        mindarThree.shouldFaceUser = true;
        await mindarThree.start();
        ensureVideoPlayback();
        startRenderLoop();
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
  mindarThree.stop();
  isRunning = false;
  toggleBtn.textContent = 'Start AR';
  switchBtn.disabled = true;
  setStatus('Stopped');
}

toggleBtn.addEventListener('click', () => {
  if (isRunning) {
    stopAR();
  } else {
    startAR();
  }
});

switchBtn.addEventListener('click', () => {
  if (!isRunning) return;
  mindarThree.switchCamera();
});

// Auto-start on load
startAR();
