import { expect, test } from "bun:test";
import { Box3, Vector3 } from "three";
import { IndoorSection } from "./src/indoor-section.js";

const square = (x, y, size) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];
const outline = square(0, 0, 20);
const origin = [1200, 850];
const plan = {
  outline,
  holes: [square(14, 14, 2)],
  extra: [],
  rooms: { 101: { ring: square(2, 2, 6) } },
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
  expect(section.children).toHaveLength(1);
  expect(section.step).toBe(4.5);
  expect(section.draw(0, 4)).toBe(false);
  const floor = section.children[0];
  expect(floor.details.visible).toBe(true);
  expect(floor.activeRoom).toBeTruthy();
  section.updateMatrixWorld(true);
  const ground = new Vector3(0, section.step, 0).applyMatrix4(
    floor.matrixWorld,
  );
  expect(ground.toArray()).toEqual([origin[0], 18.25, -origin[1]]);
  expect(new Box3().setFromObject(section).min.y).toBeCloseTo(0.25);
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
  const [first, second] = section.children;
  section.draw(100, 5);
  for (const label of ["entry", "stair", "lift"]) {
    const mesh = first.details.children.find(
      (child) => child.material === first.materials[label],
    );
    expect(mesh.geometry.attributes.position.count).toBeGreaterThan(30);
  }
  expect(second.children).toHaveLength(0);
  const partitions = first.details.children.find(
    (child) => child.isInstancedMesh && child.material === first.materials.wall,
  );
  expect(partitions.count).toBe(4);
  section.select(2, "101");
  expect(section.draw(101, 5)).toBe(true);
  expect(section.draw(600, 5)).toBe(false);
  expect(first.details.visible).toBe(false);
  expect(second.details.visible).toBe(true);
  const light = second.materials.room.color.getHex();
  section.setDark(true);
  expect(second.materials.room.color.getHex()).not.toBe(light);
  expect(second.activeRoom).toBeTruthy();
  section.dispose();
});
