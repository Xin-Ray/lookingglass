import * as THREE from "https://cdn.skypack.dev/three@0.145.0/build/three.module.js";
import { GLTFLoader } from "https://cdn.skypack.dev/three@0.145.0/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "https://cdn.skypack.dev/three@0.145.0/examples/jsm/loaders/DRACOLoader.js";

// Small helper to load the GLTF for this folder.
function loadModel() {
  const group = new THREE.Group();
  const loader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("https://www.gstatic.com/draco/v1/decoders/");
  loader.setDRACOLoader(dracoLoader);

  loader.load(
    new URL("./scene2_1.gltf", import.meta.url).href,
    (gltf) => {
      group.add(gltf.scene);
      group.userData.gltf = gltf;
      if (typeof group.userData.onLoaded === "function") {
        group.userData.onLoaded(gltf);
      }
    },
    undefined,
    (error) => {
      console.error("Failed to load res1995 model", error);
    }
  );

  return group;
}

const res1995 = loadModel();

export { res1995 };
export default res1995;
