import {
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  PCFShadowMap,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { structures } from "./architecture.js";
import { CoachFleet } from "./coach.js";

function groupLines(items, height, color, opacity = 1) {
  const a = [];
  for (const item of items) {
    const h = typeof height === "function" ? height(item) : height;
    for (const poly of item.poly || [])
      for (const ring of poly) {
        for (let i = 0; i < ring.length; i++) {
          const x = ring[i],
            y = ring[(i + 1) % ring.length];
          a.push(x[0], h, -x[1], y[0], h, -y[1]);
        }
      }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(a, 3));
  return new LineSegments(
    g,
    new LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
}
function guessMesh(f, mat) {
  const shapes = f.poly.map((poly) => {
    const shape = new Shape(poly[0].map(([a, b]) => new Vector2(a, b)));
    for (const hole of poly.slice(1))
      shape.holes.push(new Path(hole.map(([a, b]) => new Vector2(a, b))));
    return shape;
  });
  const m = new Mesh(
    new ExtrudeGeometry(shapes, {
      depth: f.h - (f.baseHeight ?? 0),
      bevelEnabled: false,
      curveSegments: 1,
    }),
    mat,
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.12;
  return m;
}
function free(node) {
  if (!node) return;
  const materials = new Set();
  node.traverse((obj) => {
    obj.geometry?.dispose();
    if (obj.material) materials.add(obj.material);
    if (obj.userData.baseMaterial) materials.add(obj.userData.baseMaterial);
  });
  for (const m of materials) m.dispose();
  node.removeFromParent();
}
export class CampusRenderer {
  constructor(canvas, onLost) {
    this.canvas = canvas;
    const context = canvas.getContext("webgl2", {
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    if (!context) throw Error("WebGL2 unavailable");
    this.r = new WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
    this.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.r.outputColorSpace = SRGBColorSpace;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = PCFShadowMap;
    this.r.shadowMap.autoUpdate = false;
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 6500);
    this.scene = new Scene();
    this.fleet = new CoachFleet();
    this.scene.add(this.fleet);
    this.scene.add(new HemisphereLight(0xfffefc, 0xbacbdb, 1.66));
    const key = new DirectionalLight(0xfffbef, 1.69);
    key.position.set(-490, 870, 365);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {
      left: -717,
      right: 717,
      top: 717,
      bottom: -717,
      near: 75,
      far: 2180,
    });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.00024;
    key.shadow.normalBias = 0.33;
    key.shadow.radius = 1;
    this.scene.add(key, key.target);
    this.sun = key;
    const fill = new DirectionalLight(0xe0f4ff, 0.29);
    fill.position.set(180, 170, -310);
    this.scene.add(fill);
    const floor = new Mesh(
      new PlaneGeometry(5400, 5400),
      new ShadowMaterial({ opacity: 0.085 }),
    );
    floor.position.y = -2.84;
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.floor = floor;
    this.selectedMat = new MeshStandardMaterial({
      polygonOffset: true,
      polygonOffsetFactor: -0.15,
      polygonOffsetUnits: -0.5,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      color: 0xf58e43,
      roughness: 0.94,
      metalness: 0,
      side: DoubleSide,
    });
    this.loader = new GLTFLoader();
    this.ray = new Raycaster();
    this.token = 0;
    this.targets = [];
    this.overlay = null;
    this.focusId = "";
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      onLost();
    });
  }
  async load(sites, bytes) {
    if (this.loading) return this.loading;
    this.loading = Promise.all(
      sites.map(async (site) => {
        const b = bytes(site.id);
        const { scene } = await this.loader.parseAsync(
          b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
          "",
        );
        const [x, y] = site.origin;
        const features = new Map(site.features.map((f) => [f.id, f]));
        const remove = [];
        scene.traverse((m) => {
          if (!m.isMesh) return;
          const f = features.get(m.userData.osm);
          if (f?.skin || f?.model || f?.court || f?.terrace) {
            remove.push(m);
            return;
          }
          if (f?.h && m.userData.displayHeight)
            m.scale.y *= (f.h + 0.35) / (m.userData.displayHeight + 0.35);
          m.receiveShadow = true;
          if (["building", "landmark"].includes(m.userData.role)) {
            m.castShadow = true;
            Object.assign(m.userData, {
              fid: m.userData.osm,
              baseMaterial: m.material,
            });
            this.targets.push(m);
          }
        });
        for (const m of remove) m.removeFromParent();
        const finishes = new Map();
        function volume(f, poly, base, top, color) {
          if (!finishes.has(color))
            finishes.set(color, new MeshStandardMaterial({ color }));
          const m = guessMesh(
            { poly, h: top, baseHeight: base },
            finishes.get(color),
          );
          m.position.set(-x, base, y);
          m.castShadow = true;
          m.receiveShadow = true;
          Object.assign(m.userData, { fid: f.id, baseMaterial: m.material });
          scene.add(m);
          return m;
        }
        for (const f of site.features) {
          if (f.skin) {
            for (const [base, top, wall, ring, cap] of f.volumes || [
              [0.3, f.h + 0.3, f.skin],
            ]) {
              const poly = ring
                ? [[ring.map(([u, v]) => [x + u, y + v])]]
                : f.poly;
              const cornice = Math.min(0.55, (top - base) * 0.2);
              this.targets.push(volume(f, poly, base, top - cornice, wall));
              this.targets.push(
                volume(f, poly, top - cornice, top, cap || 0xe4e2db),
              );
            }
          } else if (
            f.localMesh ||
            f.court ||
            f.terrace ||
            f.baseHeight != null
          ) {
            const base = f.baseHeight ?? 0.3;
            this.targets.push(
              volume(
                f,
                f.poly,
                base,
                base + f.h - (f.baseHeight ?? 0),
                f.terrace
                  ? 0xa7c28f
                  : f.baseHeight != null
                    ? 0x76aaa3
                    : 0xece4d9,
              ),
            );
          }
        }
        // Keep individual meshes for picking, but submit static geometry once per material.
        scene.updateMatrixWorld(true);
        const batches = new Map();
        scene.traverse((m) => {
          if (
            features.get(m.userData.fid)?.hasPlan ||
            !m.isMesh ||
            m.isSkinnedMesh ||
            Array.isArray(m.material)
          )
            return;
          const key = [
            m.material.uuid,
            m.castShadow,
            !!m.geometry.index,
            ...Object.keys(m.geometry.attributes),
          ].join(":");
          if (!batches.has(key)) batches.set(key, []);
          batches.get(key).push(m);
        });
        const frame = new Group();
        frame.add(scene);
        for (const meshes of batches.values()) {
          if (meshes.length < 2) continue;
          const parts = meshes.map((m) =>
            m.geometry.clone().applyMatrix4(m.matrixWorld),
          );
          const geometry = mergeGeometries(parts);
          for (const part of parts) part.dispose();
          if (!geometry) continue;
          const batch = new Mesh(geometry, meshes[0].material);
          batch.castShadow = meshes[0].castShadow;
          batch.receiveShadow = true;
          frame.add(batch);
          for (const m of meshes) {
            m.visible = false;
            m.userData.batched = true;
          }
        }
        scene.position.set(x, 0, -y);
        scene.updateMatrixWorld(true);
        for (const m of frame.children)
          if (m !== scene) m.position.copy(scene.position);
        scene.traverse((m) => {
          m.matrixAutoUpdate = false;
          m.matrixWorldAutoUpdate = false;
        });
        const buildings = site.features.filter(
          (f) =>
            f.kind === "building" &&
            f.how !== "landmark" &&
            !f.model &&
            !f.volumes,
        );
        const roofs = groupLines(buildings, (f) => f.h + 0.44, 0x4a6f68, 0.41);
        const edge = groupLines([{ poly: site.border }], 0.11, 0x437f71, 0.85);
        frame.add(roofs, edge);
        // Only show subdivisions when an actual storey count or a teaching plan exists.
        const guesses = new Group(),
          mat = new MeshStandardMaterial({
            color: 0xe7c998,
            roughness: 1,
            transparent: true,
            opacity: 0.8,
          });
        for (const f of site.features.filter((f) => f.kind === "candidate")) {
          const m = guessMesh(f, mat);
          Object.assign(m.userData, {
            baseMaterial: mat,
            fid: f.id,
            candidate: true,
          });
          guesses.add(m);
          this.targets.push(m);
        }
        frame.add(guesses);
        guesses.visible = false;
        const { group, detail } = structures(site);
        frame.add(group);
        return { frame, scene, site, roofs, edge, guesses, group, detail };
      }),
    ).then((parts) => {
      this.parts = parts;
      this.world = new Group();
      for (const group of parts) this.world.add(group.frame);
      this.scene.add(this.world);
      this.id = "all";
      this.r.shadowMap.needsUpdate = true;
    });
    return this.loading;
  }
  setShuttles(groups, locations) {
    const key = groups
      .map((g) => g.fid + ":" + g.rides.map((r) => r.key).join(","))
      .join("/");
    if (this.fleetKey === key) return;
    this.fleetKey = key;
    this.fleet.update(groups, locations);
    this.r.shadowMap.needsUpdate = true;
  }
  highlight(f) {
    if (!this.world) return;
    if (this.hoverGroup) this.hoverGroup.removeFromParent();
    this.hoverGroup = null;
    if (!f) return;
    this.hoverMaterial ??= new MeshStandardMaterial({
      color: 0x39b9a9,
      transparent: true,
      opacity: 0.53,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const group = new Group(),
      ids = new Set(f.parts || [f.parent || f.id]);
    const overlay = (m, local) => {
      const mesh = new Mesh(m.geometry, this.hoverMaterial);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m.matrixWorld);
      if (local) mesh.matrix.multiply(local);
      group.add(mesh);
    };
    for (const m of this.targets) if (ids.has(m.userData.fid)) overlay(m);
    const part = this.parts.find((p) => p.site.id === f.campus);
    part?.group.traverseVisible((m) => {
      if (!m.isInstancedMesh) return;
      const local = new Matrix4();
      m.userData.owners?.forEach((owner, i) => {
        if (ids.has(owner)) {
          m.getMatrixAt(i, local);
          overlay(m, local);
        }
      });
    });
    if (!group.children.length) return false;
    this.hoverGroup = group;
    this.world.add(group);
    return true;
  }
  moveFloor(end, room) {
    const s = this.section,
      start = s.progress;
    if (s.end !== end) {
      const distance = Math.abs(end - start);
      const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : distance * Math.max(215, 415 - 50 * (distance - 1));
      Object.assign(s, { start, end, duration, at: null });
    }
    for (const layer of this.overlay.children) {
      for (const m of layer.children) {
        const { code, base, highlight } = m.userData;
        m.material.color.set(code && code === room ? highlight : base);
      }
    }
  }
  setSelected(f, guesses, site, floor, room, indoor) {
    if (!this.world) return;
    for (const p of this.parts) p.guesses.visible = !!guesses;
    const key = [f?.id, floor, room, indoor].join("/");
    if (this.focusId === key) return;
    if (indoor && this.section?.id === f?.id) {
      this.focusId = key;
      this.moveFloor(+floor, room);
      return;
    }
    this.section = null;
    this.transitioning = false;
    this.focusId = key;
    free(this.overlay);
    this.overlay = null;
    const ids = f?.parent ? [f.parent] : f?.parts || [f?.id];
    const owner =
      f?.kind === "counter" ? site.features.find((x) => x.id === f.parent) : f;
    const slice =
      owner?.hasPlan &&
      (indoor || owner?.kind === "building") &&
      floor &&
      owner.lv &&
      +floor > 0 &&
      +floor <= owner.lv;
    for (const m of this.targets) {
      const bespoke =
        m.userData.role === "landmark" || m.userData.heightBasis === "landmark";
      const selected = ids.includes(m.userData.fid) && !bespoke;
      if (m.userData.batched) m.visible = selected;
      else if (!m.userData.candidate) m.visible = !(slice && selected);
      m.material = selected ? this.selectedMat : m.userData.baseMaterial;
    }
    if (f?.how === "landmark" || ((f?.openSpace || f?.model) && f.poly))
      this.overlay = groupLines([f], 0.6, 0xd75a0d, 1);
    const a = site.surfaces.find((s) => s.id === f?.id);
    if (a && !this.overlay) this.overlay = groupLines([a], 0.52, 0xe46410, 1);
    for (const part of this.parts) {
      part.roofs.visible = !slice || part.site !== site;
      part.group.traverse((m) => {
        if (!m.isInstancedMesh) return;
        if (m.userData.restored) {
          for (const [i, matrix] of m.userData.restored)
            m.setMatrixAt(i, matrix);
          delete m.userData.restored;
          m.instanceMatrix.needsUpdate = true;
        }
        if (!slice || part.site !== site) return;
        m.userData.owners?.forEach((id, i) => {
          if (id !== owner.id) return;
          const original = new Matrix4();
          m.getMatrixAt(i, original);
          m.userData.restored ??= [];
          m.userData.restored.push([i, original]);
          m.setMatrixAt(i, new Matrix4().makeScale(0, 0, 0));
          m.instanceMatrix.needsUpdate = true;
        });
      });
    }
    if (slice && indoor) {
      const step = owner.h / owner.lv,
        [ox, oy] = site.origin;
      this.overlay = new Group();
      this.section = {
        id: f.id,
        progress: Math.max(...Object.keys(f.indoor).map(Number)),
        step,
      };
      for (const [k, plan] of Object.entries(f.indoor)) {
        const layer = new Group();
        layer.userData = { level: +k, originZ: -oy };
        layer.renderOrder = +k;
        layer.position.set(ox, 0.25 + (k - 1) * step, -oy);
        const shape = (ring, z, h, base, code, highlight, holes = []) => {
          const material = new MeshStandardMaterial({
            color: base,
            roughness: 1,
            transparent: true,
          });
          const mesh = guessMesh({ poly: [[ring, ...holes]], h }, material);
          mesh.userData = { base, code, highlight };
          mesh.position.y = z;
          mesh.renderOrder = layer.children.length;
          layer.add(mesh);
        };
        shape(plan.outline, 0, step - 0.32, 0xece2cf, null, null, plan.holes);
        for (const ring of plan.extra) shape(ring, step - 0.31, 0.31, 0xb1c9c8);
        for (const [code, r] of Object.entries(plan.rooms)) {
          shape(r.ring, step - 0.31, 0.29, 0x739ca0, code, 0x006773);
          shape(r.inset, step - 0.02, 0.05, 0xc5e8e7, code, 0x00767c);
        }
        this.overlay.add(layer);
      }
      this.moveFloor(+floor, room);
    } else if (slice) {
      this.overlay = new Group();
      const step = owner.h / owner.lv;
      for (let level = 1; level <= +floor; level++) {
        const slab = guessMesh(
          { ...owner, h: step - 0.14 },
          new MeshStandardMaterial({
            color: level === +floor ? 0xffe3ac : 0xabc0c2,
          }),
        );
        slab.position.y = 0.3 + (level - 1) * step;
        this.overlay.add(slab);
      }
      this.overlay.add(floorMarker(owner, +floor));
    }
    if (this.overlay) this.world.add(this.overlay);
  }
  draw(v, visible, moving) {
    const { w, h, zoom, theta, tilt, cx, cy } = v;
    if (!this.world || !w || !h) return;
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.r.setSize(w, h, false);
    }
    const camera = this.camera;
    Object.assign(camera, {
      left: -w / (2 * zoom),
      right: w / (2 * zoom),
      top: h / (2 * zoom),
      bottom: -h / (2 * zoom),
    });
    // A local, cached shadow tile follows the camera. Far views render all
    // seven meshes, without paying for shadow maps that would be sub-pixel.
    const snap = (n) => Math.round(n / 350) * 350;
    const close = zoom > 0.24,
      tile = [snap(cx), snap(cy)];
    for (const p of this.parts) {
      p.frame.visible = visible.includes(p.site);
      p.detail.visible = zoom > 1.05 && !moving;
      p.roofs.material.opacity = close ? 0.41 : 0.66;
      p.edge.material.opacity = close ? 0.65 : 1;
    }
    this.fleet.visible = zoom > 0.24;
    const sun = this.sun;
    const shadowKey = close ? tile.join("/") : "off";
    if (this.shadowKey !== shadowKey && !moving) {
      this.shadowKey = shadowKey;
      sun.castShadow = close;
      this.floor.visible = close;
      if (close) {
        const [a, b] = tile;
        sun.position.set(a - 490, 870, -b + 365);
        sun.target.position.set(a, 0, -b);
        this.floor.position.set(a, -2.84, -b);
        this.r.shadowMap.needsUpdate = true;
      }
    }
    const d = Math.max(
      1650,
      (Math.hypot(w, h) / zoom) * Math.tan(tilt) * 0.62 + 440,
    );
    camera.far = d * 2 + 400;
    camera.position.set(
      cx + d * Math.sin(theta) * Math.sin(tilt),
      d * Math.cos(tilt),
      -cy + d * Math.cos(theta) * Math.sin(tilt),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(cx, 0, -cy);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    if (this.section) {
      const s = this.section,
        now = performance.now();
      s.at ??= now;
      const t = s.duration ? Math.min(1, (now - s.at) / s.duration) : 1;
      // Ease the individual slab, keeping the timeline reversible between taps.
      s.progress = s.start + (s.end - s.start) * t;
      this.transitioning = t < 1;
      const ease = (x) => x * x * (3 - 2 * x);
      this.overlay.children.forEach((layer) => {
        const { level, originZ } = layer.userData;
        const phase = Math.max(0, Math.min(1, s.progress - level + 1));
        layer.visible = phase > 0;
        if (!layer.visible) return;
        const lift = 1 - ease(phase),
          alpha = ease(Math.min(1, phase * 1.22));
        layer.position.y = 0.25 + (level - 1 + lift * 1.75) * s.step;
        layer.position.z = originZ - (lift * 32) / zoom;
        const cover = ease(Math.max(0, Math.min(1, s.progress - level)));
        for (const [j, mesh] of layer.children.entries()) {
          mesh.visible = !j || cover < 1;
          mesh.material.opacity = j ? alpha * (1 - cover) : alpha;
          if (!j)
            mesh.material.color.set(0xece2cf).multiplyScalar(1 - 0.21 * cover);
        }
      });
    }
    this.r.render(this.scene, camera);
  }
  pick(x, y) {
    if (!this.world) return null;
    this.ray.setFromCamera(
      { x: (x / this.width) * 2 - 1, y: 1 - (y / this.height) * 2 },
      this.camera,
    );
    const targets = this.targets.filter(
      (m) => !m.userData.candidate || m.parent.visible,
    );
    for (const p of this.parts)
      if (p.frame.visible)
        for (const child of p.group.children)
          if (child.isInstancedMesh) targets.push(child);
    if (this.fleet.visible)
      for (const bus of this.fleet.children)
        if (bus.visible) targets.push(...bus.children);
    for (const hit of this.ray.intersectObjects(targets, false)) {
      if (hit.object.parent?.userData.ride)
        return hit.object.parent.userData.ride;
      const data = hit.object.userData,
        id = data.fid || data.owners?.[hit.instanceId];
      if (id) return id;
    }
  }
}

// Highlight the whole storey. Room polygons are relative to the published plan,
// so never suggest a surveyed position for a classroom, door or staircase.
function floorMarker(f, n) {
  const step = f.h / f.lv,
    top = 0.35 + step * n,
    bottom = top - step,
    vertices = [];
  for (const poly of f.poly)
    for (const ring of poly) {
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i],
          [a, b] = ring[(i + 1) % ring.length];
        const p = [x, bottom + 0.27, -y],
          q = [a, bottom + 0.27, -b],
          r = [x, top - 0.22, -y],
          s = [a, top - 0.22, -b];
        vertices.push(...p, ...q, ...r, ...q, ...s, ...r);
      }
    }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  const mat = new MeshBasicMaterial({
    color: 0xffedab,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
  });
  const marker = new Mesh(geo, mat);
  marker.renderOrder = 2;
  return marker;
}
