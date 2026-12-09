import AFRAME from "aframe";
import "./style.css";

const { THREE } = AFRAME;

AFRAME.registerComponent("diner-finish", {
  schema: { default: "", oneOf: ["", "walls", "jukebox", "floor"] },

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

    if (this.data === "floor") {
      const tileFinish = {
        roughness: 0.35,
        side: THREE.DoubleSide,
        vertexColors: true,
        transparent: true,
      };
      const tiles = new Map([
        ["Floor_Tile_A", makeFinish({ ...tileFinish, color: "#3B3B3B" })],
        ["Floor_Tile_B", makeFinish({ ...tileFinish, color: "#676767" })],
      ]);

      model.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const material = mesh.material;
        const position = mesh.geometry.getAttribute("position");
        const colors = new Float32Array(position.count * 4).fill(1);
        for (let i = 0; i < position.count; i++) {
          // Fade toward the two open edges in the floor model's local space.
          const distance = Math.max(position.getX(i), position.getZ(i));
          colors[i * 4 + 3] = 1 - THREE.MathUtils.smoothstep(distance, 4.5, 7.5);
        }
        mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
        this.originalMaterials.set(mesh, material);
        mesh.material = Array.isArray(material)
          ? material.map((tile) => tiles.get(tile.name) ?? tile)
          : tiles.get(material.name) ?? material;
      });
      return;
    }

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
