import {
  Box3,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { getStructureMesh } from "./architecture";
import { CoachFleet } from "./coach";
import {
  capturePalette,
  disposeSceneResources,
  type Palette,
  stylePalette,
} from "./gpu-resources";
import {
  type CampusPart,
  createCampusPart,
  groupLines,
  guessMesh,
} from "./gpu-site";
import { type IndoorBuilding, IndoorSection } from "./indoor-section";
import type { Camera, Campus, WorldFeature } from "./types";
import { floorStep } from "./world";

type FloorBuilding = WorldFeature &
  Required<Pick<WorldFeature, "poly" | "h" | "lv">>;

let loaderPromise:
  | Promise<import("three/addons/loaders/GLTFLoader.js").GLTFLoader>
  | undefined;

function loadGltfLoader() {
  if (!loaderPromise)
    loaderPromise = import("three/addons/loaders/GLTFLoader.js").then(
      ({ GLTFLoader }) => new GLTFLoader(),
    );
  return loaderPromise;
}

const IDLE_PIXEL_RATIO_CAP = 2;
// Motion uses the padded raster cache for the main map. Keep the live
// floor/indoor pass at one physical pixel per CSS pixel so high-DPI displays
// do not spend the interaction budget on invisible samples.
const MOTION_PIXEL_RATIO_CAP = 1;

export function renderPixelRatio(
  devicePixelRatio: number,
  moving: boolean,
): number {
  const ratio =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
      ? devicePixelRatio
      : 1;
  return Math.min(
    ratio,
    moving ? MOTION_PIXEL_RATIO_CAP : IDLE_PIXEL_RATIO_CAP,
  );
}

function cutawayBounds(owner: FloorBuilding | undefined, level: number) {
  const plan = owner?.indoor?.[level];
  if (!owner || !plan) return null;
  const bounds = new Box3();
  const cap = 0.25 + floorStep(owner) * level;
  for (const [x, y] of plan.outline)
    bounds.expandByPoint(new Vector3(x, cap, -y));
  bounds.max.y = Infinity;
  return bounds;
}

function floorBuilding(
  owner: WorldFeature | undefined,
  level: number,
  indoor: boolean,
): owner is FloorBuilding {
  return (
    !!owner?.hasPlan &&
    !!owner.poly &&
    !!owner.h &&
    !!owner.lv &&
    (indoor || owner.kind === "building") &&
    level > 0 &&
    level <= owner.lv
  );
}

export class CampusRenderer<Ride extends { key: string } = { key: string }> {
  readonly r: WebGLRenderer;
  readonly camera: OrthographicCamera;
  focusId = "";
  fleetKey = "";
  hoverGroup: Group | null = null;
  section: IndoorSection | null = null;
  transitioning = false;

  private readonly scene: Scene;
  private readonly fleet: CoachFleet<Ride>;
  private readonly fleetPalette: Palette;
  private readonly sky: HemisphereLight;
  private readonly sun: DirectionalLight;
  private readonly fill: DirectionalLight;
  private readonly floor: Mesh<PlaneGeometry, ShadowMaterial>;
  private readonly selectedMat: MeshStandardMaterial;
  private readonly ray = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly parts: CampusPart[] = [];
  private readonly world = new Group();
  private readonly onContextLost: (event: Event) => void;
  private overlay: Object3D | null = null;
  private overlayPalette: Palette | null = null;
  private hoverMaterial?: MeshStandardMaterial;
  private dark = false;
  private disposed = false;
  private shadowKey?: string;
  private width = 0;
  private height = 0;
  private readonly devicePixelRatio: number;
  private pixelRatio = 1;
  private projectionKey = "";
  private cameraKey = "";

  constructor(
    private readonly canvas: HTMLCanvasElement,
    onLost: () => void,
  ) {
    const context = canvas.getContext("webgl2", {
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    if (!context) throw Error("WebGL2 unavailable");
    this.r = new WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.devicePixelRatio = window.devicePixelRatio || 1;
    this.pixelRatio = renderPixelRatio(this.devicePixelRatio, false);
    this.r.setPixelRatio(this.pixelRatio);
    this.r.outputColorSpace = SRGBColorSpace;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = PCFShadowMap;
    this.r.shadowMap.autoUpdate = false;
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 6500);
    this.scene = new Scene();
    this.fleet = new CoachFleet<Ride>();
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
    this.scene.add(this.world);
    this.onContextLost = (event) => {
      if (this.disposed) return;
      event.preventDefault();
      onLost();
    };
    canvas.addEventListener("webglcontextlost", this.onContextLost);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.hoverGroup?.removeFromParent();
    this.section?.dispose();
    const materials = new Set([this.selectedMat]);
    if (this.hoverMaterial) materials.add(this.hoverMaterial);
    const originals = this.parts
      .flatMap((part) => [...part.targets.values()])
      .flatMap((target) => target.material);
    disposeSceneResources(
      [this.scene, this.fleet.prototypeBus],
      [...materials, ...originals],
    );
    this.sun.shadow.dispose();
    this.scene.clear();
    this.world.clear();
    this.parts.length = 0;
    this.hoverGroup = null;
    this.overlay = null;
    this.overlayPalette = null;
    this.section = null;
    this.r.dispose();
    this.r.forceContextLoss();
  }

  setDark(dark: boolean) {
    if (this.disposed || this.dark === dark) return;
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
  async loadSite(
    site: Campus,
    bytes: (id: string) => Promise<Uint8Array>,
  ): Promise<void> {
    if (this.disposed) return;
    const loader = loadGltfLoader();
    const payload = await bytes(site.id);
    if (this.disposed) return;
    const buffer =
      payload.buffer instanceof ArrayBuffer
        ? payload.buffer.slice(
            payload.byteOffset,
            payload.byteOffset + payload.byteLength,
          )
        : payload.slice().buffer;
    const parser = await loader;
    if (this.disposed) return;
    const model = await parser.parseAsync(buffer, "");
    if (this.disposed) {
      disposeSceneResources(model.scenes);
      return;
    }
    const part = createCampusPart(site, model.scene, this.dark);
    this.parts.push(part);
    this.world.add(part.frame);
    this.focusId = "";
    this.r.shadowMap.needsUpdate = true;
  }
  setShuttles(...[groups, locations]: Parameters<CoachFleet<Ride>["update"]>) {
    if (this.disposed) return;
    const key = groups
      .map(
        (group) =>
          `${group.fid}:${group.rides.map((ride) => ride.key).join(",")}`,
      )
      .join("/");
    if (this.fleetKey === key) return;
    this.fleetKey = key;
    this.fleet.update(groups, locations);
    this.r.shadowMap.needsUpdate = true;
  }
  highlight(f: WorldFeature | null | undefined): boolean {
    if (this.disposed) return false;
    if (this.hoverGroup) this.hoverGroup.removeFromParent();
    this.hoverGroup = null;
    if (!f) return false;
    this.hoverMaterial ??= new MeshStandardMaterial({
      color: this.dark ? 0x48aeaa : 0x39b9a9,
      transparent: true,
      opacity: 0.53,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const hoverMaterial = this.hoverMaterial;
    const group = new Group();
    const ids = new Set(f.parts || [f.parent || f.id]);
    const overlay = (m: Mesh, local?: Matrix4) => {
      const mesh = new Mesh(m.geometry, hoverMaterial);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m.matrixWorld);
      if (local) mesh.matrix.multiply(local);
      group.add(mesh);
    };
    for (const part of this.parts) {
      for (const [mesh, target] of part.targets) {
        if (target.id && ids.has(target.id)) overlay(mesh);
      }
    }
    const part = this.parts.find((part) => part.site.id === f.campus);
    part?.group.traverseVisible((object) => {
      const mesh = getStructureMesh(object);
      if (!mesh) return;
      const local = new Matrix4();
      mesh.userData.owners.forEach((owner, i) => {
        if (owner && ids.has(owner)) {
          mesh.getMatrixAt(i, local);
          overlay(mesh, local);
        }
      });
    });
    if (!group.children.length) return false;
    this.hoverGroup = group;
    this.world.add(group);
    return true;
  }
  setSelected(
    feature: WorldFeature | null | undefined,
    guesses: boolean,
    site: Campus,
    floor: string | number | null | undefined,
    room = "",
    indoor = false,
  ) {
    if (this.disposed) return;
    for (const part of this.parts) part.guesses.visible = !!guesses;
    const key = [feature?.id, floor, room, indoor].join("/");
    if (this.focusId === key) return;
    const level = Number(floor);
    const owner =
      feature?.kind === "counter"
        ? site.features.find((place) => place.id === feature.parent)
        : (feature ?? undefined);
    const building = floorBuilding(owner, level, indoor) ? owner : undefined;
    if (
      indoor &&
      building?.indoor?.[level] &&
      this.section?.buildingId === building.id &&
      this.focusId
    ) {
      this.focusId = key;
      if (this.section.end !== level) this.cutStructures(site, building, level);
      this.section.select(level, room);
      return;
    }

    if (this.section) {
      this.section.dispose();
      this.r.shadowMap.needsUpdate = true;
    } else if (this.overlay) {
      disposeSceneResources([this.overlay]);
      this.overlay.removeFromParent();
    }
    this.section = null;
    this.transitioning = false;
    this.focusId = key;
    this.overlay = null;
    this.overlayPalette = null;

    const ids = feature?.parent
      ? [feature.parent]
      : feature?.parts || [feature?.id];
    for (const part of this.parts) {
      for (const [mesh, target] of part.targets) {
        const selected = ids.includes(target.id) && !target.bespoke;
        if (target.batched) mesh.visible = selected;
        else if (!target.candidate) mesh.visible = !(building && selected);
        mesh.material = selected ? this.selectedMat : target.material;
      }
    }
    if (
      !building &&
      feature &&
      (feature.how === "landmark" ||
        ((feature.openSpace || feature.model) && feature.poly))
    ) {
      this.overlay = groupLines([feature], 0.6, 0xd75a0d, 1);
    }
    const surface = site.surfaces.find((item) => item.id === feature?.id);
    if (!building && surface && !this.overlay)
      this.overlay = groupLines([surface], 0.52, 0xe46410, 1);
    this.cutStructures(site, building, indoor ? level : 0);
    if (building && indoor && building.indoor?.[level]) {
      const cutaway: IndoorBuilding = { ...building, indoor: building.indoor };
      this.section = new IndoorSection(
        cutaway,
        site.origin,
        level,
        room,
        matchMedia("(prefers-reduced-motion: reduce)").matches,
        this.dark,
      );
      this.overlay = this.section;
      this.r.shadowMap.needsUpdate = true;
    } else if (building) {
      const overlay = new Group();
      const step = building.h / building.lv;
      for (let storey = 1; storey <= level; storey++) {
        const slab = guessMesh(
          { ...building, h: step - 0.14 },
          new MeshStandardMaterial({
            color: storey === level ? 0xffe3ac : 0xabc0c2,
          }),
        );
        slab.position.y = 0.3 + (storey - 1) * step;
        overlay.add(slab);
      }
      overlay.add(floorMarker(building, level));
      this.overlay = overlay;
    }
    if (this.overlay) {
      if (!this.section) {
        this.overlayPalette = capturePalette(this.overlay, { tint: 0xd8dfe4 });
        stylePalette(this.overlayPalette, this.dark);
      }
      this.world.add(this.overlay);
    }
  }

  private cutStructures(
    site: Campus,
    owner: FloorBuilding | undefined,
    level: number,
  ) {
    const bounds = cutawayBounds(owner, level);
    const hidden = new Matrix4().makeScale(0, 0, 0);
    const box = new Box3();
    let changed = false;
    for (const part of this.parts) {
      part.roofs.visible = !owner || part.site !== site;
      part.group.traverse((object) => {
        const mesh = getStructureMesh(object);
        if (!mesh) return;
        const restored = mesh.userData.restored;
        if (restored?.length) {
          for (const [i, matrix] of restored) mesh.setMatrixAt(i, matrix);
          mesh.instanceMatrix.needsUpdate = true;
          changed = true;
        }
        delete mesh.userData.restored;
        if (!owner || part.site !== site) return;
        mesh.userData.owners?.forEach((id, i) => {
          if (id !== owner.id && !(id && bounds && part.elevated.has(id)))
            return;
          const original = new Matrix4();
          mesh.getMatrixAt(i, original);
          if (id !== owner.id && bounds) {
            // Roof paths may span several wings. Suppress only the elevated
            // pieces that would cross this wing's current cutaway.
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            const local = mesh.geometry.boundingBox;
            if (!local) return;
            box.copy(local).applyMatrix4(original);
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
  draw(
    v: Camera,
    visible: readonly Campus[],
    moving: boolean,
    viewport: Pick<Camera, "w" | "h"> = v,
  ) {
    const { w, h, zoom, theta, tilt, cx, cy } = v;
    if (this.disposed || !w || !h) return;
    if (viewport.w !== this.width || viewport.h !== this.height) {
      this.width = viewport.w;
      this.height = viewport.h;
      this.r.setSize(this.width, this.height, false);
    }
    const close = zoom > 0.24;
    const ratio = renderPixelRatio(this.devicePixelRatio, moving);
    if (ratio !== this.pixelRatio) {
      this.pixelRatio = ratio;
      this.r.setPixelRatio(ratio);
      this.r.setSize(this.width, this.height, false);
    }
    const shadows = close && !moving;
    if (this.sun.castShadow !== shadows) {
      this.sun.castShadow = shadows;
      this.floor.receiveShadow = shadows;
      if (shadows) this.r.shadowMap.needsUpdate = true;
    }
    const camera = this.camera;
    const projectionKey = `${w}/${h}/${zoom}`;
    if (this.projectionKey !== projectionKey) {
      this.projectionKey = projectionKey;
      Object.assign(camera, {
        left: -w / (2 * zoom),
        right: w / (2 * zoom),
        top: h / (2 * zoom),
        bottom: -h / (2 * zoom),
      });
      camera.updateProjectionMatrix();
    }
    // A local, cached shadow tile follows the camera. Far views render all
    // seven meshes, without paying for shadow maps that would be sub-pixel.
    const snap = (n: number) => Math.round(n / 350) * 350;
    const tile = [snap(cx), snap(cy)] as const;
    for (const p of this.parts) {
      p.frame.visible = visible.includes(p.site);
      p.detail.visible = zoom > 1.05 && !moving;
      p.roofs.material.opacity = close ? 0.41 : 0.66;
      p.edge.material.opacity = close ? 0.65 : 1;
    }
    this.fleet.visible = zoom > 0.24;
    this.floor.visible = close && !moving;
    const sun = this.sun;
    const shadowKey = close ? tile.join("/") : "off";
    if (this.shadowKey !== shadowKey && !moving) {
      this.shadowKey = shadowKey;
      sun.castShadow = close;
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
    const cameraKey = `${w}/${h}/${zoom}/${theta}/${tilt}/${cx}/${cy}`;
    if (this.cameraKey !== cameraKey) {
      this.cameraKey = cameraKey;
      camera.far = d * 2 + 400;
      camera.position.set(
        cx + d * Math.sin(theta) * Math.sin(tilt),
        d * Math.cos(tilt),
        -cy + d * Math.cos(theta) * Math.sin(tilt),
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(cx, 0, -cy);
      camera.updateMatrixWorld(true);
    }
    this.transitioning =
      this.section?.draw(performance.now(), zoom, moving) ?? false;
    this.r.render(this.scene, camera);
  }
  pick(x: number, y: number): string | Ride | undefined {
    if (this.disposed || !this.width || !this.height) return undefined;
    this.ray.setFromCamera(
      this.pointer.set((x / this.width) * 2 - 1, 1 - (y / this.height) * 2),
      this.camera,
    );
    const targets: Object3D[] = [];
    for (const part of this.parts) {
      for (const [mesh, target] of part.targets) {
        if (!target.candidate || mesh.parent?.visible) targets.push(mesh);
      }
    }
    for (const part of this.parts) {
      if (!part.frame.visible) continue;
      for (const child of part.group.children)
        if (getStructureMesh(child)) targets.push(child);
    }
    if (this.fleet.visible) {
      for (const bus of this.fleet.children)
        if (bus.visible) targets.push(...bus.children);
    }
    for (const hit of this.ray.intersectObjects(targets, false)) {
      const ride = this.fleet.rideFor(hit.object);
      if (ride) return ride;
      const structure = getStructureMesh(hit.object);
      if (structure && hit.instanceId !== undefined) {
        const id = structure.userData.owners[hit.instanceId];
        if (id) return id;
      } else if (hit.object instanceof Mesh) {
        for (const part of this.parts) {
          const id = part.targets.get(hit.object)?.id;
          if (id) return id;
        }
      }
    }
    return undefined;
  }
}

// Highlight the whole storey. Room polygons are relative to the published plan,
// so never suggest a surveyed position for a classroom, door or staircase.
function floorMarker(f: FloorBuilding, n: number) {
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
