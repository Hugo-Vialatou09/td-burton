import { defineConfig } from "vite";

// base : préfixe des chemins du site. Sur GitHub Pages, le site est publié sous
// https://identifiant.github.io/nom-du-depot/ : base doit donc valoir "/nom-du-depot/"
// (avec les deux « / »). Une valeur incorrecte donne une page blanche en production.
export default defineConfig({
  base: "/<TD-vr-Vialatou>/", // remplacez <REPO_NAME> par le nom exact de votre dépôt
});