import AFRAME from "aframe";
import "./style.css";
import { decorate } from "./decor.js";

const { THREE } = AFRAME;

// Fondu de 120 ms pour éviter un clic entre deux boucles.
function prepareLoop(audio) {
  const { buffer } = audio;
  const fade = Math.round(buffer.sampleRate * 0.12);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < fade; i++) {
      const end = samples.length - fade + i;
      const mix = i / (fade - 1);
      samples[end] = samples[end] * (1 - mix) + samples[i] * mix;
    }
  }
  // Les 120 premières ms sont déjà dans le fondu.
  audio.setLoopStart(fade / buffer.sampleRate);
}

AFRAME.registerComponent("jukebox-audio", {
  dependencies: ["sound"],

  init() {
    const scene = this.el.sceneEl;
    const context = scene.audioListener.context;
    const resume = () => {
      if (context.state === "suspended" || context.state === "interrupted") {
        context.resume().catch(console.warn);
      }
    };
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    for (const event of ["pointerdown", "touchend", "keydown", "click"]) {
      window.addEventListener(event, resume, { ...options, capture: true });
    }
    scene.addEventListener("enter-vr", resume, options);
    scene.addEventListener("exit-vr", resume, options);

    const sound = this.el.components.sound;
    const start = () => sound.playSound(prepareLoop);
    if (sound.loaded) start();
    else this.el.addEventListener("sound-loaded", start, { ...options, once: true });
  },

  remove() {
    this.events.abort();
  },
});

// Le GLB est parfois chargé avant le composant.
function watchModel(el, callback) {
  const onLoad = (event) => callback(event.detail.model);
  el.addEventListener("model-loaded", onLoad);
  const model = el.getObject3D("mesh");
  if (model) callback(model);
  return () => el.removeEventListener("model-loaded", onLoad);
}

AFRAME.registerComponent("gltf-loop", {
  schema: { type: "string" },

  init() {
    this.stopWatching = watchModel(this.el, (model) => this.playClip(model));
  },

  playClip(model) {
    this.mixer?.stopAllAction();
    this.mixer = null;

    const clip = model.animations?.find(({ name }) => name === this.data);
    if (!clip) return;

    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.clipAction(clip).play(); // Lecture en boucle par défaut.
  },

  tick(_time, delta) {
    this.mixer?.update(delta / 1000);
  },

  remove() {
    this.stopWatching();
    this.mixer?.stopAllAction();
  },
});

AFRAME.registerComponent("diner-finish", {
  schema: { type: "string" },

  init() {
    this.stopWatching = watchModel(this.el, (model) => {
      this.restore?.();
      this.restore = decorate(model, this.data);
    });
  },

  remove() {
    this.stopWatching();
    this.restore?.();
  },
});

// Le clic du regard lance les deux secondes de tremblement.
AFRAME.registerComponent("eject-vinyl", {
  schema: { type: "selector" },

  events: {
    click() {
      this.ejectAt = this.el.sceneEl.time + 2000;
    },
    mouseleave() {
      this.ejectAt = null;
    },
  },

  tick(time) {
    if (!this.ejectAt || time < this.ejectAt) return;
    this.ejectAt = null;
    this.el.emit("eject", {}, false);
    this.data.setAttribute("visible", true);
    this.data.emit("eject", {}, false);
  },
});
