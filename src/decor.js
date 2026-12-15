import AFRAME from "aframe";

const { THREE } = AFRAME;

const finishes = {
  base: { color: "#6D073B", roughness: 0.55 },
  walls: { color: "#931744", roughness: 0.9 },
  silhouette: { color: "#210510", roughness: 1 },
  bulb: { color: "#FF8545", emissive: "#FF6500", emissiveIntensity: 2, roughness: 0.3 },
  orange: { color: "#6D073B", emissive: "#FD5A11", emissiveIntensity: 1.65 },
  amber: { color: "#931744", emissive: "#FE8D29", emissiveIntensity: 1.2 },
};

const lampColors = {
  Lamp_Stem_Material: finishes.base.color,
  Lamp_Base_Material: finishes.base.color,
  Lamp_Shade_Outer_Material: finishes.base.color,
  Lamp_Shade_Inner_Material: "#FF8545",
};

const tiles = { Floor_Tile_A: "#3B3B3B", Floor_Tile_B: "#676767" };

// Fondu sur les deux côtés sans mur.
function fadeFloor(mesh) {
  const position = mesh.geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 4).fill(1);
  for (let i = 0; i < position.count; i++) {
    const distance = Math.max(position.getX(i), position.getZ(i));
    colors[i * 4 + 3] = 1 - THREE.MathUtils.smoothstep(distance, 4.5, 7.5);
  }
  mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
}

// Les noms des pièces viennent du GLB.
function finishKey(type, mesh, material) {
  switch (type) {
    case "lamp":
    case "round-table": return material;
    case "floor": return material.name;
    case "walls": return "walls";
    case "fan": return material.name === "Fan | Warm orange opal" ? "bulb" : "silhouette";
    case "jukebox": {
      const name = mesh.name.toLowerCase().replaceAll("_", " ");
      if (/outer arch bezel|rounded column|decorative bar|speaker inner rim/.test(name)) return "orange";
      if (/selection tile|push button|console end insert/.test(name)) return "amber";
      return "base";
    }
    default: return "base";
  }
}

function createMaterial(type, key) {
  if (type === "floor") {
    return new THREE.MeshStandardMaterial({
      color: tiles[key], roughness: 0.35, side: THREE.DoubleSide, vertexColors: true, transparent: true,
    });
  }

  const material = key.isMaterial ? key.clone() : new THREE.MeshStandardMaterial(finishes[key]);
  if (type === "lamp") {
    material.color.set(lampColors[key.name]);
    if (key.name !== "Lamp_Shade_Inner_Material") {
      material.metalness = 0;
      material.roughness = finishes.base.roughness;
    }
  }
  if (key.name === "Lamp_Shade_Inner_Material") {
    material.emissive.set("#FF6500");
    material.emissiveIntensity = 2;
  }
  return material;
}

export function decorate(model, type) {
  const materials = new Map();
  const restore = [];

  model.traverse((part) => {
    if (type === "fan" && part.isPointLight) {
      const original = part.clone();
      restore.push(() => part.copy(original, false));
      part.color.set("#FF8545");
      part.intensity = 1.5;
      part.distance = 4;
      part.decay = 2;
    }
    if (type === "lamp" && part.isLight) {
      const visible = part.visible;
      restore.push(() => { part.visible = visible; });
      part.visible = false;
    }
    if (!part.isMesh) return;
    if (type === "floor") {
      fadeFloor(part);
      // Sinon le damier masque la lumière.
      const order = part.renderOrder;
      restore.push(() => { part.renderOrder = order; });
      part.renderOrder = -1;
    }

    function replace(material) {
      const key = finishKey(type, part, material);
      if (type === "floor" && !tiles[key]) return material;
      if (type === "lamp" && !lampColors[key.name]) return material;
      if (!materials.has(key)) materials.set(key, createMaterial(type, key));
      return materials.get(key);
    }

    const original = part.material;
    restore.push(() => { part.material = original; });
    part.material = Array.isArray(original) ? original.map(replace) : replace(original);
  });

  return () => {
    for (const reset of restore) reset();
    for (const material of materials.values()) material.dispose();
  };
}
