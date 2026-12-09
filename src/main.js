import AFRAME from "aframe";
import "./style.css";

const { THREE } = AFRAME;

AFRAME.registerComponent("diner-finish", {
  schema: { default: "", oneOf: ["", "walls", "jukebox"] },

  init() {
    this.originalMaterials = new Map();
    this.finishes = [];
    this.onModelLoaded = ({ detail: { model } }) => this.applyFinish(model);
    this.el.addEventListener("model-loaded", this.onModelLoaded);

    const model = this.el.getObject3D("mesh");
    if (model) this.applyFinish(model);
  },

  applyFinish(model) {
    this.restoreMaterials();

    const makeFinish = (properties) => {
      const material = new THREE.MeshStandardMaterial(properties);
      this.finishes.push(material);
      return material;
    };

    const walls = this.data === "walls";
    const base = makeFinish({
      color: walls ? "#931744" : "#6D073B",
      roughness: walls ? 0.9 : 0.55,
    });
    const orange = walls ? null : makeFinish({
      color: "#6D073B", emissive: "#FD5A11", emissiveIntensity: 1.65,
    });
    const amber = walls ? null : makeFinish({
      color: "#931744", emissive: "#FE8D29", emissiveIntensity: 1.2,
    });

    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      this.originalMaterials.set(mesh, mesh.material);
      mesh.material = base;
      if (walls) return;

      const name = mesh.name.toLowerCase().replaceAll("_", " ");
      if (/outer arch bezel|rounded column|decorative bar|speaker inner rim/.test(name)) {
        mesh.material = orange;
      } else if (/selection tile|push button|console end insert/.test(name)) {
        mesh.material = amber;
      }
    });
  },

  restoreMaterials() {
    for (const [mesh, material] of this.originalMaterials) mesh.material = material;
    this.originalMaterials.clear();
    for (const material of this.finishes) material.dispose();
    this.finishes.length = 0;
  },

  remove() {
    this.el.removeEventListener("model-loaded", this.onModelLoaded);
    this.restoreMaterials();
  },
});
