// Exposes window.Render3D for the classic game.js. three.js and the assets load only when asked
// (Render3D.load()), and any failure leaves Render3D.failed set so the game keeps drawing in 2D.
const api = {
  ready: false, failed: false, error: null, loading: null,
  load() {
    if (!api.loading) {
      api.loading = (async () => {
        try {
          const [{ default: manifest }, mod] = await Promise.all([import('./manifest.js'), import('./renderer.js')]);
          const r = await mod.createRenderer3D(manifest, { log: (m) => console.log(`[3D] ${m}`) });
          Object.assign(api, r, { fightersFromGame: mod.fightersFromGame, manifest, ready: true });
          console.log(`[3D] realistic renderer ready${r.usingStandIn ? ' (Xbot stand-in: add your Mixamo files under public/assets/mixamo/)' : ''}`);
        } catch (e) {
          Object.assign(api, { failed: true, error: e });
          console.warn('[3D] realistic renderer unavailable, falling back to 2D classic:', e);
        }
        dispatchEvent(new Event(api.ready ? 'render3d-ready' : 'render3d-failed'));
        return api;
      })();
    }
    return api.loading;
  },
};
window.Render3D = api;
