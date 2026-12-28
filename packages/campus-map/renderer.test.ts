import assert from "node:assert/strict";
import { test } from "node:test";
import { bounds, origin, roofName, tileFrame } from "@life-ustc/campus-map";
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Texture,
} from "three";
import { disposeSceneResources } from "./src/gpu-resources";

test("render geometry needs no DOM, application or database", () => {
  assert.deepEqual(origin([117.21, 31.79]), [0, 0]);
  assert.deepEqual(
    bounds([
      [8, -1],
      [-4, 2],
      [1, -3],
    ]),
    [-4, -3, 8, 2],
  );
  const { cx, cy } = tileFrame({ extent: [-4, -3, 8, 2] });
  assert.deepEqual({ cx, cy }, { cx: 2, cy: -0.5 });
  assert.equal(roofName("西区学生公寓 11 号楼"), "11#");
  assert.equal(roofName("第三教学楼"), "三教");
});
test("the GPU backend is a separate entry", async () => {
  const { CampusRenderer, renderPixelRatio } = await import(
    "@life-ustc/campus-map/gpu"
  );
  assert.equal(typeof CampusRenderer, "function");
  assert.equal(renderPixelRatio(3, false), 2);
  assert.equal(renderPixelRatio(3, true), 1.25);
  assert.equal(renderPixelRatio(1, true), 1);
  assert.equal(renderPixelRatio(Number.NaN, false), 1);
});

test("disposing a scene releases shared model resources once", () => {
  const root = new Group();
  const prototype = new Group();
  const geometry = new BoxGeometry();
  const map = new Texture();
  const material = new MeshStandardMaterial({ map });
  const restoredMaterial = new MeshStandardMaterial({ map });
  const instances = new InstancedMesh(geometry, material, 2);
  const releases: string[] = [];
  geometry.addEventListener("dispose", () => releases.push("geometry"));
  material.addEventListener("dispose", () => releases.push("material"));
  restoredMaterial.addEventListener("dispose", () => releases.push("previous"));
  instances.addEventListener("dispose", () => releases.push("instances"));
  map.addEventListener("dispose", () => releases.push("texture"));
  root.add(instances, new Mesh(geometry, material));
  prototype.add(new Mesh(geometry, material));

  disposeSceneResources([root, prototype], [material, restoredMaterial]);

  assert.deepEqual(releases.sort(), [
    "geometry",
    "instances",
    "material",
    "previous",
    "texture",
  ]);
});
