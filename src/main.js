import AFRAME from "aframe";
import "./style.css";

const { THREE } = AFRAME;

AFRAME.registerComponent("gltf-loop", {
  schema: { type: "string" },

  init() {
    this.onModelLoaded = ({ detail: { model } }) => this.playClip(model);
    this.el.addEventListener("model-loaded", this.onModelLoaded);

    const model = this.el.getObject3D("mesh");
    if (model) this.playClip(model);
  },

  playClip(model) {
    this.mixer?.stopAllAction();
    this.mixer = null;

    const clip = model.animations?.find(({ name }) => name === this.data);
    if (!clip) return;

    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
  },

  tick(_time, delta) {
    this.mixer?.update(delta / 1000);
  },

  remove() {
    this.el.removeEventListener("model-loaded", this.onModelLoaded);
    this.mixer?.stopAllAction();
    this.mixer = null;
  },
});

AFRAME.registerComponent("diner-finish", {
  schema: { default: "", oneOf: ["", "walls", "jukebox", "floor", "fan", "cabinet", "lamp", "bottle", "burger"] },

  init() {
    this.originalMaterials = new Map();
    this.originalLightColors = new Map();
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

    if (this.data === "fan") {
      const fog = this.el.sceneEl.getDOMAttribute("fog");
      const { color } = typeof fog === "string" ? AFRAME.utils.styleParser.parse(fog) : fog ?? {};
      if (!color) return;

      const tintedMaterials = new Map();
      const tint = (material) => {
        if (!tintedMaterials.has(material)) {
          const tinted = material.clone();
          tinted.color.set(color);
          tinted.fog = true;
          tintedMaterials.set(material, tinted);
          this.finishes.push(tinted);
        }
        return tintedMaterials.get(material);
      };

      model.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const material = mesh.material;
        this.originalMaterials.set(mesh, material);
        mesh.material = Array.isArray(material) ? material.map(tint) : tint(material);
      });
      return;
    }

    const palettes = {
      lamp: {
        Lamp_Stem_Material: "#D57A50",
        Lamp_Base_Material: "#420A29",
        Lamp_Shade_Outer_Material: "#931744",
        Lamp_Shade_Inner_Material: "#FEA667",
      },
      cabinet: {
        Cabinet_Base_Material: "#420A29",
        Cabinet_Body_Material: "#6D073B",
        Cabinet_Doors_Material: "#931744",
        Cabinet_Drawers_Material: "#931744",
        Cabinet_Top_Material: "#420A29",
        Cabinet_Handles_Material: "#FEA667",
        Cabinet_Trim_Material: "#D57A50",
      },
      bottle: {
        Bottle_Glass_Material: "#931744",
        Bottle_Logo_Material: "#FEA667",
        Bottle_Cap_Material: "#420A29",
      },
      burger: {
        "Burger | Bottom_Bun": "#D57A50",
        "Burger | Lettuce": "#BF4668",
        "Burger | Patty": "#A61730",
        "Burger | Sesame_Seeds": "#FEA667",
        "Burger | Pink lettering": "#DD7587",
        "Burger | Top_Bun": "#D57A50",
      },
    };
    const palette = palettes[this.data];
    if (palette) {
      const lamp = this.data === "lamp";
      const finishes = new Map();

      model.traverse((mesh) => {
        if (lamp && mesh.isLight) {
          this.originalLightColors.set(mesh, mesh.color.clone());
          mesh.color.set("#FEA667");
        }
        if (!mesh.isMesh || !Object.hasOwn(palette, mesh.material.name)) return;
        const material = mesh.material;
        if (!finishes.has(material)) {
          const finish = material.clone();
          finish.color.set(palette[material.name]);
          if (material.name === "Lamp_Shade_Inner_Material") {
            finish.emissive.set("#FE8D29");
            finish.emissiveIntensity = 0.6;
          }
          if (material.name === "Bottle_Logo_Material") finish.transmission = 0.25;
          if (this.data === "burger") {
            finish.emissive.copy(finish.color);
            finish.emissiveIntensity = 1.35;
          }
          this.finishes.push(finish);
          finishes.set(material, finish);
        }
        this.originalMaterials.set(mesh, material);
        mesh.material = finishes.get(material);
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
    for (const [light, color] of this.originalLightColors) light.color.copy(color);
    this.originalLightColors.clear();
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
