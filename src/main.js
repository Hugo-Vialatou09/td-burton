import AFRAME from "aframe";
import { decorate } from "./decor.js";

const { THREE } = AFRAME;

// Sur mobile, look-controls consulte cette permission dès son initialisation.
const scene = document.querySelector("a-scene");
if (window.DeviceOrientationEvent?.requestPermission && !scene.components["device-orientation-permission-ui"]) {
  scene.initComponent("device-orientation-permission-ui", "");
}

window.addEventListener("DOMContentLoaded", () => {
  const ecran = document.getElementById("ecran-entree");
  const bouton = document.getElementById("btn-entrer");

  // Attendre la caméra et les composants si le clic arrive très tôt.
  const ready = scene.renderStarted ? Promise.resolve() : new Promise((resolve) => {
    scene.addEventListener("renderstart", resolve, { once: true });
  });
  ready.then(() => scene.camera.el.pause());

  bouton.addEventListener("click", async () => {
    if (bouton.disabled) return;
    bouton.disabled = true;
    const context = scene.audioListener?.context ?? THREE.AudioContext.getContext();
    const resume = () => {
      if (context.state === "suspended" || context.state === "interrupted") {
        return context.resume();
      }
    };

    // Le navigateur exige que resume soit appelé directement pendant le clic.
    try {
      await resume();
    } catch {
      bouton.disabled = false;
      ecran.querySelector("p").textContent = "SON BLOQUÉ — RÉESSAYEZ";
      return;
    }

    await ready;
    ecran.style.opacity = "0";
    setTimeout(() => ecran.remove(), 1000);
    scene.camera.el.play();
    scene.addEventListener("enter-vr", resume);
    scene.addEventListener("exit-vr", resume);

    // L’autoplay natif peut démarrer avant le clic. On le diffère avec data-autoplay.
    scene.querySelectorAll("[sound][data-autoplay]").forEach((el) => {
      const sound = el.components.sound;
      const play = () => {
        if (!sound.pool.children.some((source) => source.isPlaying)) {
          sound.playSound(prepareLoop);
        }
      };
      if (sound.loaded) play();
      else el.addEventListener("sound-loaded", play, {
        once: true, signal: el.components["jukebox-audio"].events.signal,
      });
    });
  });
});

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
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    const sound = this.el.components.sound;
    const discs = this.el.parentEl.querySelectorAll(".vinyle");
    // Le grésillement baisse pendant les deux dernières sorties.
    discs[discs.length - 2]?.addEventListener("eject", () => {
      this.el.emit("fade-out", {}, false);
    }, options);
    const lastDisc = discs[discs.length - 1];
    lastDisc?.addEventListener("animationcomplete__sortie", () => {
      this.events.abort();
      sound.stopSound();
    }, options);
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

const lapDuration = 18000; // Un tour en 18 secondes.
const ejectInterval = 1200; // 1,2 seconde entre deux vinyles.

AFRAME.registerComponent("eject-vinyl", {
  schema: { type: "selectorAll" },

  init() {
    this.next = 0;
  },

  events: {
    click() {
      if (this.next === 0) this.ejectAt = this.el.sceneEl.time + 2000;
    },
    mouseleave() {
      // Après le premier disque, la série continue sans le regard.
      if (this.next === 0) {
        this.ejectAt = null;
        this.el.emit("stop-vibration", {}, false);
      }
    },
    insert({ detail }) {
      for (const disc of this.data) {
        if (disc !== detail.disc) disc.emit("drop", {}, false);
      }
    },
  },

  tick(time) {
    if (!this.ejectAt || time < this.ejectAt) return;
    if (this.next === 0) {
      // Un seul disque revient, après son propre tour de salle.
      const chosen = this.data[Math.floor(Math.random() * this.data.length)];
      chosen.components["vinyl-flight"].jukebox = this.el;

      // Charger uniquement le morceau choisi pendant le vol.
      const musique = document.getElementById("jukebox-musique");
      musique.setAttribute("sound", "src", `url(${chosen.dataset.musique})`);
      chosen.addEventListener("animationcomplete__retour", () => {
        musique.emit("play-track", {}, false);
      }, { once: true });

      const lastDisc = this.data[this.data.length - 1];
      lastDisc.addEventListener("animationcomplete__sortie", () => {
        this.el.emit("stop-vibration", {}, false);
      }, { once: true });
      this.el.classList.remove("cible");
    }

    const disc = this.data[this.next];
    disc.setAttribute("visible", true);
    disc.emit("eject", {}, false);
    this.next++;
    this.ejectAt = this.next < this.data.length ? time + ejectInterval : null;
  },
});

// Le vol commence quand le disque a fini de sortir du jukebox.
AFRAME.registerComponent("vinyl-flight", {
  events: {
    animationcomplete__sortie() {
      this.start = this.el.sceneEl.time;
      this.exit = this.el.object3D.position.clone();
    },
    drop() {
      // Arrêter l'orbite pour garder la position en X et Z pendant la chute.
      this.exit = null;
    },
    animationcomplete__retour() {
      this.el.setAttribute("visible", false);
      this.el.components.sound.stopSound();
      this.jukebox.emit("stop-vibration", {}, false);
    },
  },

  tick(time) {
    if (!this.exit) return;
    const disc = this.el.object3D;
    const elapsed = time - this.start;
    const t = elapsed / 1000;
    const angle = 2 * Math.PI * elapsed / lapDuration;
    const lift = THREE.MathUtils.smoothstep(t, 0, 1.5);

    // Trajectoire autour des tables, avec 18 cm d'oscillation verticale.
    disc.position.set(
      3.2 * Math.cos(angle),
      2.15 + 0.18 * Math.sin(2 * t),
      -4.4 + 2.65 * Math.sin(angle),
    );
    disc.parent.worldToLocal(disc.position);
    disc.position.lerp(this.exit, 1 - lift);

    // Le disque choisi se remet à plat devant la fente.
    const approach = this.jukebox
      ? THREE.MathUtils.smoothstep(elapsed, lapDuration - 1500, lapDuration)
      : 0;
    disc.position.lerp(this.exit, approach);
    disc.rotation.set(THREE.MathUtils.degToRad(62) * (1 - approach), -angle, 0, "YXZ");
    disc.rotateY(3 * t);
    if (approach === 1) {
      this.exit = null;
      this.el.emit("insert", {}, false);
      this.jukebox.emit("insert", { disc: this.el }, false);
    }
  },
});
