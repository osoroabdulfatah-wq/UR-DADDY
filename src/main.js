import './style.css';
import * as THREE from 'three';
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js';

const container = document.querySelector('#ar-container');
const statusBadge = document.querySelector('#status-badge');
const toggleBtn = document.querySelector('#toggle-ar');
const switchBtn = document.querySelector('#switch-camera');

const setStatus = (text, state = '') => {
  statusBadge.textContent = text;
  statusBadge.className = state ? `status-badge ${state}` : 'status-badge';
};

const mindarThree = new MindARThree({
  container,
  imageTargetSrc: `${import.meta.env.BASE_URL}targets.mind`,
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

async function startAR() {
  if (isRunning) return;
  toggleBtn.disabled = true;
  setStatus('Starting camera & MindAR...');

  try {
    await mindarThree.start();
    const video = mindarThree.video || container.querySelector('video');
    if (video) {
      video.muted = true;
      video.playsInline = true;
      video.play().catch(() => {});
    }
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
  } catch (err) {
    console.error('Failed to start MindAR:', err);
    toggleBtn.disabled = false;
    setStatus('Camera or target error (check console / HTTPS)', 'error');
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
