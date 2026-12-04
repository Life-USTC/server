import { expect } from "@playwright/test";
import { makeSignature } from "better-auth/crypto";
import { USTC_CATALOG_LINKS } from "@/features/catalog-links/lib/catalog-links";
import { test as restStateTest } from "../_shared/state-fixture";

restStateTest(
  "openapi.state-setting-status",
  { tag: ["@OpenAPI/REST"] },
  async ({ rest: { db, origin }, request, run, auth }) => {
    await run(async () => {
      const marker = crypto.randomUUID();
      const user = await db.user.create({
        data: { email: `${marker}@state-setting.test` },
      });
      const seed = await db.section.findFirstOrThrow({
        where: { retiredAt: null, semesterId: { not: null } },
      });
      const section = await db.section.create({
        data: {
          jwId: 1_400_000_000 + Math.floor(Math.random() * 100_000_000),
          code: `STATE.${marker.slice(0, 8)}`,
          courseId: seed.courseId,
          semesterId: seed.semesterId,
        },
      });
      const homework = await db.homework.create({
        data: { sectionId: section.id, title: marker, createdById: user.id },
      });
      const comment = await db.comment.create({
        data: { sectionId: section.id, body: marker, userId: user.id },
      });
      const organizer = await db.youngOrganizer.create({
        data: { name: marker, normalizedName: marker },
      });
      const event = await db.youngEvent.create({
        data: {
          youngId: marker,
          name: marker,
          organizerId: organizer.id,
          isActive: true,
          rawJson: {},
        },
      });
      const notification = await db.youngNotification.create({
        data: {
          userId: user.id,
          kind: "event",
          title: marker,
          body: marker,
          dedupeKey: marker,
        },
      });
      const todo = await db.todo.create({
        data: { userId: user.id, title: marker },
      });
      const token = crypto.randomUUID();
      await db.session.create({
        data: {
          userId: user.id,
          sessionToken: token,
          expires: new Date(Date.now() + 3600_000),
        },
      });
      const context = auth;
      const cookie = `${context.authCookies.sessionToken.name}=${encodeURIComponent(`${token}.${await makeSignature(token, context.secret)}`)}`;
      const slug = USTC_CATALOG_LINKS[0].slug;
      const cases = [
        {
          path: "/api/community/descriptions",
          body: {
            targetType: "section",
            sectionJwId: section.jwId,
            content: "State setting description",
          },
          count: () =>
            db.description.count({ where: { sectionId: section.id } }),
        },
        {
          path: "/api/workspace/bus-preferences",
          body: { showDepartedTrips: true },
          count: () =>
            db.busUserPreference.count({
              where: { userId: user.id, showDepartedTrips: true },
            }),
        },
        {
          path: "/api/workspace/link-pins",
          form: true,
          body: { slug, action: "pin", returnTo: "/" },
          count: () =>
            db.workspaceLinkPin.count({ where: { userId: user.id, slug } }),
        },
        {
          path: "/api/workspace/link-pins/batch",
          body: { items: [{ slug, action: "pin" }] },
          count: () =>
            db.workspaceLinkPin.count({ where: { userId: user.id, slug } }),
        },
        {
          path: "/api/workspace/subscriptions",
          method: "PATCH",
          body: { sectionIds: [section.id] },
          count: () =>
            db.userSectionSubscription.count({
              where: { userId: user.id, sectionId: section.id },
            }),
        },
        {
          path: "/api/workspace/subscriptions/batch",
          body: {
            sectionIds: [section.id],
            action: "add",
            semesterId: section.semesterId,
          },
          count: () =>
            db.userSectionSubscription.count({
              where: { userId: user.id, sectionId: section.id },
            }),
        },
        {
          path: "/api/workspace/subscriptions/import-codes",
          body: { codes: [section.code], semesterId: section.semesterId },
          count: () =>
            db.userSectionSubscription.count({
              where: { userId: user.id, sectionId: section.id },
            }),
        },
        {
          path: `/api/workspace/subscriptions/${section.jwId}`,

          method: "PATCH",
          body: { kind: "regular" },
          count: () =>
            db.userSectionSubscription.count({
              where: {
                userId: user.id,
                sectionId: section.id,
                kind: "regular",
              },
            }),
        },
        {
          path: `/api/community/comments/${comment.id}/reactions`,

          body: { type: "heart" },
          count: () =>
            db.commentReaction.count({
              where: { userId: user.id, commentId: comment.id, type: "heart" },
            }),
        },
        {
          path: `/api/workspace/homeworks/${homework.id}/completion`,

          method: "PUT",
          body: { completed: true },
          count: () =>
            db.homeworkCompletion.count({
              where: { userId: user.id, homeworkId: homework.id },
            }),
        },
        {
          path: "/api/workspace/homeworks/completions",
          method: "PUT",
          body: { items: [{ homeworkId: homework.id, completed: true }] },
          count: () =>
            db.homeworkCompletion.count({
              where: { userId: user.id, homeworkId: homework.id },
            }),
        },
        {
          path: `/api/workspace/todos/${todo.id}`,

          method: "PATCH",
          body: { completed: true },
          count: () =>
            db.todo.count({
              where: { userId: user.id, id: todo.id, completed: true },
            }),
        },
        {
          path: "/api/workspace/todos/batch",
          method: "PATCH",
          body: { items: [{ todoId: todo.id, completed: true }] },
          count: () =>
            db.todo.count({
              where: { userId: user.id, id: todo.id, completed: true },
            }),
        },
        {
          path: `/api/workspace/young-event-subscriptions/${event.youngId}`,

          method: "PUT",
          body: { subscribed: true },
          count: () =>
            db.userYoungEventSubscription.count({
              where: { userId: user.id, youngId: event.youngId },
            }),
        },
        {
          path: `/api/workspace/young-organizer-subscriptions/${organizer.id}`,

          method: "PUT",
          body: { subscribed: true },
          count: () =>
            db.userYoungOrganizerSubscription.count({
              where: { userId: user.id, organizerId: organizer.id },
            }),
        },
        {
          path: `/api/workspace/young-notifications/${notification.id}/read`,

          body: {},
          count: () =>
            db.youngNotification.count({
              where: {
                userId: user.id,
                id: notification.id,
                readAt: { not: null },
              },
            }),
        },
      ];
      for (const item of cases) {
        const method = item.method ?? "POST";
        const path = item.path;
        for (const repeat of [0, 1]) {
          const response = await request.fetch(`${origin}${item.path}`, {
            method,
            headers: {
              cookie,
              origin,
              accept: "application/json",
              "content-type": item.form
                ? "application/x-www-form-urlencoded"
                : "application/json",
            },
            data: item.form
              ? new URLSearchParams(
                  Object.entries(item.body).map(([key, value]) => [
                    key,
                    String(value),
                  ]),
                ).toString()
              : JSON.stringify(item.body),
            maxRedirects: 0,
          });
          const body = await response.text();
          expect(
            response.status(),
            `${method} ${path} attempt${repeat}: ${body}`,
          ).toBe(200);
          expect(await item.count(), path).toBe(1);
        }
      }
    });
  },
);
