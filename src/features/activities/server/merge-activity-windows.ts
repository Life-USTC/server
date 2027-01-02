type ReadWindow<T> = (
  offset: number,
  limit: number,
  hydrate: boolean,
) => Promise<T[]>;

export async function mergeActivityWindows<L, R>(
  left: ReadWindow<L>,
  right: ReadWindow<R>,
  compare: (left: L, right: R) => number,
  offset: number,
  limit: number,
  maxRightOffset = offset,
): Promise<(L | R)[]> {
  if (offset > 0 && maxRightOffset === 0) return left(offset, limit, true);
  let leftOffset = 0;
  let rightOffset = 0;
  if (offset > 0) {
    let low = Math.max(0, offset - maxRightOffset);
    let high = offset;
    let boundary = offset;
    // The two prefixes must contain exactly offset rows between them, with
    // neither prefix containing a row after the other stream's first result.
    while (low <= high) {
      leftOffset = boundary;
      rightOffset = offset - leftOffset;
      const [[leftBefore, leftAfter], [rightBefore, rightAfter]] =
        await Promise.all([
          atBoundary(left, leftOffset),
          atBoundary(right, rightOffset),
        ]);
      if (
        leftOffset &&
        rightAfter !== undefined &&
        (leftBefore === undefined || compare(leftBefore, rightAfter) > 0)
      ) {
        high = leftOffset - 1;
      } else if (
        rightOffset &&
        leftAfter !== undefined &&
        (rightBefore === undefined || compare(leftAfter, rightBefore) <= 0)
      ) {
        low = leftOffset + 1;
      } else break;
      boundary = low + Math.floor((high - low) / 2);
    }
  }

  const [l, r] = await Promise.all([
    left(leftOffset, limit, true),
    right(rightOffset, limit, true),
  ]);
  const result: (L | R)[] = [];
  let i = 0;
  let j = 0;
  while (result.length < limit && (i < l.length || j < r.length)) {
    if (j === r.length || (i < l.length && compare(l[i], r[j]) <= 0)) {
      result.push(l[i++]);
    } else result.push(r[j++]);
  }
  return result;
}

async function atBoundary<T>(read: ReadWindow<T>, offset: number) {
  if (offset === 0) {
    const [first] = await read(0, 1, false);
    return [undefined, first] as const;
  }
  return read(offset - 1, 2, false);
}
