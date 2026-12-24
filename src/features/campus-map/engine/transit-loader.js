export async function fetchTimetable(signal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("/campus/map/transit", { signal });
      if (!res.ok) throw Error("Transit unavailable");
      return await res.json();
    } catch (error) {
      if (signal.aborted || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}
