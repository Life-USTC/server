import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, InstancedMesh, Mesh, type Object3D, Vector3 } from "three";
import { IndoorSection } from "./src/indoor-section";
import type { IndoorPlan, Point, Ring } from "./src/types";

const square = (x: number, y: number, size: number): Ring => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];
const outline = square(0, 0, 20);
const origin: Point = [1200, 850];
const plan: IndoorPlan = {
  outline,
  holes: [square(14, 14, 2)],
  extra: [],
  rooms: { 101: { ring: square(2, 2, 6), center: [5, 5] } },
};

test("a sparse indoor plan aligns with the campus and renders only known floors", () => {
  const section = new IndoorSection(
    {
      id: "building",
      h: 23,
      lv: 4,
      poly: [[outline.map(([x, y]) => [x + origin[0], y + origin[1]])]],
      indoor: { 4: plan },
    },
    origin,
    4,
    "101",
    true,
    false,
  );
  assert.equal(section.children.length, 1);
  assert.equal(section.step, 4.5);
  assert.equal(section.draw(0, 4), false);
  const floor = section.floors[0];
  assert.ok(floor.details);
  assert.equal(floor.details.visible, true);
  assert.ok(floor.activeRoom);
  section.updateMatrixWorld(true);
  const ground = new Vector3(0, section.step, 0).applyMatrix4(
    floor.matrixWorld,
  );
  assert.deepEqual(ground.toArray(), [origin[0], 18.25, -origin[1]]);
  assert.ok(Math.abs(new Box3().setFromObject(section).min.y - 0.25) < 0.005);
  section.dispose();
});

test("facilities and room surfaces appear on the exposed floor and update with the theme", () => {
  const section = new IndoorSection(
    {
      id: "building",
      h: 8.2,
      lv: 2,
      poly: [[outline]],
      indoor: {
        1: {
          ...plan,
          facilities: [
            { kind: "entry", p: [10, 1] },
            { kind: "stairs", p: [10, 8] },
            { kind: "lift", p: [10, 12] },
          ],
        },
        2: plan,
      },
    },
    [0, 0],
    1,
    "",
    false,
    false,
  );
  const [first, second] = section.floors;
  section.draw(100, 5);
  assert.ok(first.details);
  for (const label of ["entry", "stair", "lift"] as const) {
    const mesh: Object3D | undefined = first.details.children.find(
      (child) =>
        child instanceof Mesh && child.material === first.materials[label],
    );
    assert.ok(mesh instanceof Mesh);
    assert.ok(mesh.geometry.attributes.position.count > 30);
  }
  assert.equal(second.children.length, 0);
  const partitions = first.details.children.find(
    (child) =>
      child instanceof InstancedMesh && child.material === first.materials.wall,
  );
  assert.ok(partitions instanceof InstancedMesh);
  assert.equal(partitions.count, 4);
  section.select(2, "101");
  assert.equal(section.draw(101, 5), true);
  assert.equal(section.draw(600, 5), false);
  assert.equal(first.details.visible, false);
  assert.equal(second.details?.visible, true);
  const light = second.materials.room.color.getHex();
  section.setDark(true);
  assert.notEqual(second.materials.room.color.getHex(), light);
  assert.ok(second.activeRoom);
  section.dispose();
});
