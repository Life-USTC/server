import {
  Box3,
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
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { structures } from "./architecture.js";
import { CoachFleet } from "./coach.js";
import { IndoorSection } from "./indoor-section.js";
import { floorStep } from "./world.js";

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
// Scene colors are authored in the model's material names. The dark palette
// uses the same land, path and building roles as the canvas map.
const nightColors = {
  ground: 0x25383d,
  grass: 0x2e453b,
  paved: 0x38494e,
  water: 0x315468,
  pitch: 0x345047,
  track: 0x75594d,
  line: 0x9bb7ac,
  walk: 0x3b4d50,
  road: 0x405155,
  building: 0x52636c,
  home: 0x52636c,
  class: 0x4a7274,
  library: 0x4c6879,
  service: 0x536764,
  culture: 0x67647b,
  food: 0x756852,
  sport: 0x4e6976,
  clinic: 0x775f62,
};

function capturePalette(root, { tint, localMaterials = false } = {}) {
  const materials = new Map();
  const clones = new Map();
  root.traverse((object) => {
    if (!object.material) return;
    if (localMaterials && object.material.vertexColors) {
      // The architecture builder shares the tunnel material between renderers.
      const shared = object.material;
      if (!clones.has(shared)) clones.set(shared, shared.clone());
      object.material = clones.get(shared);
    }
    const uses = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of uses) {
      if (!material.color || materials.has(material)) continue;
      const light = material.color.clone();
      const night = nightColors[material.name];
      const dark = tint
        ? light.clone().multiply(new Color(tint))
        : night !== undefined
          ? new Color(night)
          : new Color(0x52636c).lerp(light, 0.065);
      materials.set(material, { light, dark });
    }
  });
  return materials;
}

function stylePalette(materials, dark) {
  if (!materials) return;
  for (const [material, colors] of materials) {
    material.color.copy(dark ? colors.dark : colors.light);
  }
}

function cutawayBounds(owner, level) {
  if (!owner?.indoor?.[level]) return null;
  const bounds = new Box3();
  const cap = 0.25 + floorStep(owner) * level;
  for (const [x, y] of owner.indoor[level].outline) {
    bounds.expandByPoint(new Vector3(x, cap, -y));
  }
  bounds.max.y = Infinity;
  return bounds;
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
    this.fleetPalette = capturePalette(this.fleet.prototypeBus, {
      tint: 0xacb6bc,
    });
    this.scene.add(this.fleet);
    this.sky = new HemisphereLight(0xfffefc, 0xbacbdb, 1.66);
    this.scene.add(this.sky);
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
    this.fill = fill;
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
    this.parts = [];
    this.world = new Group();
    this.scene.add(this.world);
    this.focusId = "";
    this.dark = false;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      onLost();
    });
  }
  setDark(dark) {
    if (this.dark === dark) return;
    this.dark = dark;
    this.sky.intensity = dark ? 0.69 : 1.66;
    this.sun.intensity = dark ? 1.02 : 1.69;
    this.fill.intensity = dark ? 0.33 : 0.29;
    this.section?.setDark(dark);
    this.selectedMat.color.setHex(dark ? 0xbb773d : 0xf58e43);
    this.hoverMaterial?.color.setHex(dark ? 0x48aeaa : 0x39b9a9);
    stylePalette(this.fleetPalette, dark);
    stylePalette(this.overlayPalette, dark);
    for (const part of this.parts) {
      stylePalette(part.palette, dark);
      stylePalette(part.structurePalette, dark);
    }
  }
  async loadSite(site, bytes) {
    const b = await bytes(site.id);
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
          const poly = ring ? [[ring.map(([u, v]) => [x + u, y + v])]] : f.poly;
          const cornice = Math.min(0.55, (top - base) * 0.2);
          this.targets.push(volume(f, poly, base, top - cornice, wall));
          this.targets.push(
            volume(f, poly, top - cornice, top, cap || 0xe4e2db),
          );
        }
      } else if (f.localMesh || f.court || f.terrace || f.baseHeight != null) {
        const base = f.baseHeight ?? 0.3;
        this.targets.push(
          volume(
            f,
            f.poly,
            base,
            base + f.h - (f.baseHeight ?? 0),
            f.terrace ? 0xa7c28f : f.baseHeight != null ? 0x76aaa3 : 0xece4d9,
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
        f.kind === "building" && f.how !== "landmark" && !f.model && !f.volumes,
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
    const structurePalette = capturePalette(group, {
      tint: 0x657782,
      localMaterials: true,
    });
    const palette = capturePalette(frame);
    stylePalette(palette, this.dark);
    stylePalette(structurePalette, this.dark);
    frame.add(group);
    this.parts.push({
      frame,
      scene,
      site,
      roofs,
      edge,
      guesses,
      group,
      detail,
      palette,
      structurePalette,
      elevated: new Set(
        site.features.filter((f) => f.paths?.length).map((f) => f.id),
      ),
    });
    this.world.add(frame);
    this.focusId = "";
    this.r.shadowMap.needsUpdate = true;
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
      color: this.dark ? 0x48aeaa : 0x39b9a9,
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
  setSelected(f, guesses, site, floor, room, indoor) {
    if (!this.world) return;
    for (const p of this.parts) p.guesses.visible = !!guesses;
    const key = [f?.id, floor, room, indoor].join("/");
    if (this.focusId === key) return;
    if (indoor && this.section?.buildingId === f?.id && this.focusId) {
      this.focusId = key;
      if (this.section.end !== +floor) this.cutStructures(site, f, +floor);
      this.section.select(+floor, room);
      return;
    }
    if (this.section) {
      this.section.dispose();
      this.r.shadowMap.needsUpdate = true;
    } else free(this.overlay);
    this.section = null;
    this.transitioning = false;
    this.focusId = key;
    this.overlay = null;
    this.overlayPalette = null;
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
    if (
      !slice &&
      (f?.how === "landmark" || ((f?.openSpace || f?.model) && f.poly))
    )
      this.overlay = groupLines([f], 0.6, 0xd75a0d, 1);
    const a = site.surfaces.find((s) => s.id === f?.id);
    if (!slice && a && !this.overlay)
      this.overlay = groupLines([a], 0.52, 0xe46410, 1);
    this.cutStructures(site, slice ? owner : null, indoor ? +floor : null);
    if (slice && indoor) {
      this.section = new IndoorSection(
        owner,
        site.origin,
        +floor,
        room,
        matchMedia("(prefers-reduced-motion: reduce)").matches,
        this.dark,
      );
      this.overlay = this.section;
      this.r.shadowMap.needsUpdate = true;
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
    if (this.overlay) {
      if (!this.section) {
        this.overlayPalette = capturePalette(this.overlay, { tint: 0xd8dfe4 });
        stylePalette(this.overlayPalette, this.dark);
      }
      this.world.add(this.overlay);
    }
  }
  cutStructures(site, owner, level) {
    const bounds = cutawayBounds(owner, level);
    const hidden = new Matrix4().makeScale(0, 0, 0);
    const box = new Box3();
    let changed = false;
    for (const part of this.parts) {
      part.roofs.visible = !owner || part.site !== site;
      part.group.traverse((mesh) => {
        if (!mesh.isInstancedMesh) return;
        const restored = mesh.userData.restored;
        if (restored?.length) {
          for (const [i, matrix] of restored) mesh.setMatrixAt(i, matrix);
          mesh.instanceMatrix.needsUpdate = true;
          changed = true;
        }
        delete mesh.userData.restored;
        if (!owner || part.site !== site) return;
        mesh.userData.owners?.forEach((id, i) => {
          if (id !== owner.id && !(bounds && part.elevated.has(id))) return;
          const original = new Matrix4();
          mesh.getMatrixAt(i, original);
          if (id !== owner.id) {
            // Roof paths may span several wings. Suppress only the elevated
            // pieces that would cross this wing's current cutaway.
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            box.copy(mesh.geometry.boundingBox).applyMatrix4(original);
            if (box.min.y < bounds.min.y || !box.intersectsBox(bounds)) return;
          }
          mesh.userData.restored ??= [];
          mesh.userData.restored.push([i, original]);
          mesh.setMatrixAt(i, hidden);
          mesh.instanceMatrix.needsUpdate = true;
          changed = true;
        });
      });
    }
    if (changed) this.r.shadowMap.needsUpdate = true;
  }
  draw(v, visible, moving, viewport = v) {
    const { w, h, zoom, theta, tilt, cx, cy } = v;
    if (!this.world || !w || !h) return;
    if (viewport.w !== this.width || viewport.h !== this.height) {
      this.width = viewport.w;
      this.height = viewport.h;
      this.r.setSize(this.width, this.height, false);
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
    this.transitioning = this.section?.draw(performance.now(), zoom) ?? false;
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
