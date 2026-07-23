import * as THREE from "https://cdn.skypack.dev/three@0.145.0/build/three.module.js";

import anihuman1 from "../models/anihuman1/index.js";
import anihuman2 from "../models/anihuman2/index.js";
import CAR from "../models/CAR/index.js";
import map from "../models/map/index.js";
import res1995 from "../models/res1995/index.js";
import res2010 from "../models/res2010/index.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202a3a);
const mixers = [];

// Large white ground plane covering the whole map area (XZ plane at y=0).
const groundGeometry = new THREE.PlaneGeometry(2000, 2000);
const groundMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff });
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -2;
ground.receiveShadow = true;
scene.add(ground);

function enableShadows(root) {
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) child.material.needsUpdate = true;
    }
  });
}

function setStaticPose(model, gltf, timeFraction = 0.3) {
  if (!gltf.animations || gltf.animations.length === 0) return;
  const mixer = new THREE.AnimationMixer(gltf.scene || model);
  const clip = gltf.animations[0];
  const action = mixer.clipAction(clip);
  action.play();
  action.paused = true;
  action.time = Math.max(0, Math.min(timeFraction * clip.duration, clip.duration));
  mixer.update(0); // bake pose
}

// Add the models to the scene.
anihuman1.scale.set(10, 10, 10);
anihuman1.position.set(-0.1, 0.08, -48.65);
anihuman1.rotation.y = Math.PI / 9;
scene.add(anihuman1);

anihuman2.scale.set(10, 10, 10);
anihuman2.position.set(304.6, -1, -86.5);
anihuman2.rotation.y = -Math.PI / 8;
scene.add(anihuman2);

CAR.scale.set(5, 5, 5);
CAR.position.set(0, 0, 0);
scene.add(CAR);

map.scale.set(10, 10, 10);
map.position.set(120, 9, -50);
map.rotation.y = -Math.PI / 2;
scene.add(map);

res1995.scale.set(8, 8, 8);
res1995.position.set(0, 0, -50);
scene.add(res1995);

res2010.scale.set(10, 10, 10);
res2010.position.set(-60, -1, -20);
scene.add(res2010);

// Kick off any animations embedded in the GLTFs once they load.
function enableAnimations(root, gltf) {
  if (!gltf.animations || gltf.animations.length === 0) return;
  const mixer = new THREE.AnimationMixer(gltf.scene || root);
  gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
  mixers.push(mixer);
}

function armModelForAnimation(model) {
  if (model.userData.gltf) {
    enableAnimations(model, model.userData.gltf);
    enableShadows(model.userData.gltf.scene || model);
  } else {
    model.userData.onLoaded = (gltf) => {
      enableAnimations(model, gltf);
      enableShadows(gltf.scene || model);
    };
  }
}

armModelForAnimation(anihuman1);
// Freeze anihuman2 on a specific animation pose instead of T-pose.
if (anihuman2.userData.gltf) {
  setStaticPose(anihuman2, anihuman2.userData.gltf);
  enableShadows(anihuman2.userData.gltf.scene || anihuman2);
} else {
  anihuman2.userData.onLoaded = (gltf) => {
    setStaticPose(anihuman2, gltf);
    enableShadows(gltf.scene || anihuman2);
  };
}
armModelForAnimation(CAR);
armModelForAnimation(map);
armModelForAnimation(res1995);
armModelForAnimation(res2010);

const directionalLight = new THREE.DirectionalLight(0xffffff, 2);
directionalLight.position.set(40, 80, 80);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.set(2048, 2048);
directionalLight.shadow.camera.near = 10;
directionalLight.shadow.camera.far = 300;
scene.add(directionalLight);

const ambientLight = new THREE.AmbientLight(0xf5f7ff, 0.5);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight(0xe0e0ff, 0x404040, 0.8);
hemiLight.position.set(0, 50, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff2e0, 1.3);
sunLight.position.set(-120, 200, 120);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 500;
scene.add(sunLight);

const warmSpot = new THREE.SpotLight(0xffd8a8, 1.5, 260, Math.PI / 4, 0.3);
warmSpot.position.set(-40, 80, -30);
warmSpot.target.position.set(-60, 0, -20);
warmSpot.castShadow = true;
warmSpot.shadow.mapSize.set(1024, 1024);
scene.add(warmSpot);
scene.add(warmSpot.target);

const coolFill = new THREE.PointLight(0xc8ddff, 0.8, 240);
coolFill.position.set(120, 60, -40);
coolFill.castShadow = true;
scene.add(coolFill);

export { scene, mixers };
export default scene;
export { CAR as carModel };
