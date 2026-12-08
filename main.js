import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createChair } from "./chair.js";
import { createFold } from "./fold.js";
import "./style.css";

const canvas = document.querySelector("#chair");
const stage = document.querySelector(".stage");
const loading = document.querySelector("#loading");
const reset = document.querySelector("#reset");
const slider = document.querySelector("#fold-progress");
const poseStatus = document.querySelector("#pose-status");
const buttons = [...document.querySelectorAll("[data-pose]")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const positions = new Map([
  [0, "Folded"],
  [0.44, "Tablet upright"],
  [0.6, "Tablet open"],
  [1, "Seat down"],
]);
const query = new URLSearchParams(location.search);
const initialPose = new Map([["upright", 0.44], ["tablet", 0.6], ["open", 1]]).get(query.get("pose")) ?? 0;
const insideView = query.get("view") === "inside";

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.06);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.65;
  room.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xfff1de, 1.85);
  key.position.set(-1.9, 4.1, 2.0);
  key.target.position.set(0, 0.35, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.05, right: 1.05, top: 1.05, bottom: -1.05, near: 0.5, far: 7 });
  key.shadow.normalBias = 0.008;
  key.shadow.bias = -0.0002;
  key.shadow.radius = 3;
  scene.add(key, key.target, new THREE.HemisphereLight(0xebf1ff, 0x9d8b72, 0.63));

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.ShadowMaterial({ opacity: 0.15, color: 0x263244 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  const { chair, applyPose, seat, carrier, roll } = createChair();
  scene.add(chair);

  const camera = new THREE.PerspectiveCamera(33, 1, 0.035, 18);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = !reducedMotion.matches;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = Math.PI / 2 - 0.035;
  controls.minDistance = 1.15;
  controls.maxDistance = 5;

  let viewDistance = 1;
  const homeDirection = new THREE.Vector3(...(insideView ? [.78, .34, -.48] : [-.56, .24, .82])).normalize();
  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const aspect = width / height;
    const nextDistance = (insideView ? 1.24 : 2.23) * Math.max(1, 0.95 / aspect);
    camera.position.sub(controls.target).multiplyScalar(nextDistance / viewDistance).add(controls.target);
    viewDistance = nextDistance;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  function resetView() {
    // Discard the remainder of an orbit gesture before restoring the camera.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    if (insideView) controls.target.set(-.178, .635, .195);
    else controls.target.set(-.013, .48, .045);
    camera.position.copy(homeDirection).multiplyScalar(viewDistance).add(controls.target);
    controls.update();
    controls.enableDamping = damping;
  }
  resize();
  resetView();
  new ResizeObserver(resize).observe(stage);
  reset.addEventListener("click", resetView);

  const fold = createFold(initialPose);
  let previousProgress;
  let previousLabel;
  function updatePose(progress) {
    if (progress === previousProgress) return;
    previousProgress = progress;
    applyPose(progress);
    slider.value = Math.round(progress * 1000);
    const label = positions.get(progress);
    if (label !== previousLabel) {
      previousLabel = label;
      poseStatus.textContent = label ?? "In motion";
      for (const button of buttons) {
        button.setAttribute("aria-pressed", Number(button.dataset.pose) === progress);
      }
    }
    slider.setAttribute("aria-valuetext", label ?? `${Math.round(progress * 100)} percent open`);
  }

  for (const button of buttons) {
    button.addEventListener("click", () => fold.goTo(Number(button.dataset.pose), reducedMotion.matches));
    button.disabled = false;
  }
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tablet = roll.getObjectByName("Rounded beech writing tablet");
  let pressedAt;
  canvas.addEventListener("pointerdown", (event) => {
    if (event.isPrimary && event.button === 0) pressedAt = [event.clientX, event.clientY];
  });
  canvas.addEventListener("pointercancel", () => { pressedAt = undefined; });
  canvas.addEventListener("pointerup", (event) => {
    if (!event.isPrimary || !pressedAt) return;
    const [x, y] = pressedAt;
    pressedAt = undefined;
    if (Math.hypot(event.clientX - x, event.clientY - y) > 5) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    if (ray.intersectObject(chair, true)[0]?.object !== tablet) return;
    const destination = previousProgress < .44 ? .44 : previousProgress < .60 ? .60 : 0;
    fold.goTo(destination, reducedMotion.matches);
  });
  slider.disabled = reset.disabled = false;
  slider.addEventListener("input", () => fold.seek(Number(slider.value) / 1000));
  reducedMotion.addEventListener("change", (event) => {
    controls.enableDamping = !event.matches;
    if (event.matches) fold.advance(2);
  });
  updatePose(initialPose);
  loading.hidden = true;

  const timer = new THREE.Timer();
  timer.connect(document);
  if (import.meta.env.DEV) window.__app = { renderer, camera, model: chair, seat, carrier, roll };
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const delta = timer.getDelta();
    updatePose(fold.advance(Math.min(delta, 0.1)));
    controls.update(delta);
    renderer.render(scene, camera);
    window.__ready = true;
  });
}

start().catch((error) => {
  loading.textContent = "The 3D model couldn’t load. Reload the page in a WebGL 2–capable browser.";
  console.error(error);
});
