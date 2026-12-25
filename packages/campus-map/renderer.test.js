import { expect, test } from "bun:test";
import { bounds, origin, roofName, tileFrame } from "@life-ustc/campus-map";

test("render geometry needs no DOM, application or database", () => {
  expect(origin([117.21, 31.79])).toEqual([0, 0]);
  expect(
    bounds([
      [8, -1],
      [-4, 2],
      [1, -3],
    ]),
  ).toEqual([-4, -3, 8, 2]);
  expect(tileFrame({ extent: [-4, -3, 8, 2] })).toMatchObject({
    cx: 2,
    cy: -0.5,
  });
  expect(roofName("西区学生公寓 11 号楼")).toBe("11#");
  expect(roofName("第三教学楼")).toBe("三教");
});
test("the GPU backend is a separate entry", async () => {
  expect(
    (await import("@life-ustc/campus-map/gpu")).CampusRenderer,
  ).toBeFunction();
});
