import { hash } from "node:crypto";
import { isRegistration } from "@/features/agent/lib/activity-tasks";
import { readActivityTasks } from "@/features/agent/server/activity-tasks";
import type { Prisma } from "@/generated/prisma/client";

type Target = {
  occurrence: string;
  kind: string;
  title: string;
  endsAt: Date | null;
  endDay?: boolean;
  requiresSignup?: boolean | null;
  applyEndAt?: Date | null;
};

// Stable per owner and source across saves from different article links.
// A user-created to-do with the same title never shares this identity.
export function campusTodoPrefix(userId: string, occurrence: string) {
  return (
    "campus-" +
    hash("sha256", JSON.stringify([userId, occurrence]), "hex") +
    "-"
  );
}

export function campusTodoKey(id: string) {
  return id.match(/^campus-[a-f0-9]{64}-/)?.[0];
}

export async function removeCampusTodos(
  tx: Prisma.TransactionClient,
  userId: string,
  occurrence: string,
) {
  await tx.todo.deleteMany({
    where: {
      userId,
      id: { startsWith: campusTodoPrefix(userId, occurrence) },
      completed: false,
      updatedAt: { equals: tx.todo.fields.createdAt },
    },
  });
}

export async function saveCampusTodos(
  tx: Prisma.TransactionClient,
  userId: string,
  target: Target,
) {
  if (target.kind === "service_change") return;
  const now = new Date();
  const data: Prisma.TodoCreateManyInput[] = [];
  const add = (key: string, title: string, end: Date | null, day = false) => {
    if (!end || end <= now) return;
    // Day-only bounds are exclusive at the following Shanghai midnight.
    data.push({
      id: campusTodoPrefix(userId, target.occurrence) + key,
      userId,
      title,
      dueAt: day ? new Date(+end - 1) : end,
      createdAt: now,
      updatedAt: now,
    });
  };
  if (target.kind === "deadline") {
    add("todo", target.title, target.endsAt, target.endDay);
  } else {
    const tasks = await readActivityTasks(
      tx,
      target.occurrence,
      target.applyEndAt,
    );
    if (target.requiresSignup !== false) {
      const signup = tasks.find(isRegistration);
      add(
        "signup",
        `报名${target.title}`,
        target.applyEndAt ?? signup?.endsAt ?? null,
        !target.applyEndAt && signup?.endDay,
      );
    }
    for (const task of tasks) {
      if (!isRegistration(task))
        add(task.occurrence, task.title, task.endsAt, task.endDay);
    }
  }
  if (data.length) await tx.todo.createMany({ data, skipDuplicates: true });
}
