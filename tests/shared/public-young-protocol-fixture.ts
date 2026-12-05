import { getYoungEventDetailRoute } from "@/lib/api/routes/young-event-routes";
import { createGraphqlYoga } from "@/lib/graphql/server";
import { publicCatalogProtocolTest } from "./public-catalog-protocol-fixture";

export const publicYoungProtocolTest = publicCatalogProtocolTest.extend(
  "state",
  async ({
    isolatedDatabase: { owner: db },
    protocolRuntime,
    publicCatalogMcp,
    task: {
      context: { expect },
    },
  }) =>
    protocolRuntime.run(async () => {
      const youngId = `public-contract-${crypto.randomUUID()}`;
      const description =
        '<p onclick="evil()">Description</p><script>evil()</script><iframe src="https://evil.test"></iframe><img src="https://young.ustc.edu.cn/login/group1/M00/example.jpg">';
      const notes =
        '<strong onmouseover="evil()">Notes</strong><script>evil()</script><iframe></iframe>';
      const upstream = {
        id: youngId,
        itemName: "Public source fixture",
        baseContent: description,
        conceive: notes,
        module_dictText: "智",
        activityLevel_dictText: "校级",
        form_dictText: "现场参与",
        sponsor_dictText: "Event sponsor",
        linkMan: "Published event contact",
        tel: "0551-12345678",
        validHour: 2,
        duration: 3,
        serviceHour: 1,
        sumHours: 8,
        sumPersons: 4,
        partakeNum: 5,
        favCount: 6,
        itemLimitNum: 10,
        itemStatus: "activity-code",
        itemStatus_dictText: "Published",
        applyStatus: "signup-code",
        needApply: "0",
        registrationStatus: "",
        st: "2026-09-20 08:30:00",
        et: "2026-09-20 09:30:00",
      };
      const rawPlace = {
        id: "slot-source-id",
        placeInfo: "East hall",
        placeSt: "2026-09-20 08:30:00",
        placeEt: "2026-09-20 09:30:00",
      };
      const expectedRaw = {
        ...upstream,
        itemPlaceDTO: { itemId: youngId, places: [rawPlace] },
      };
      async function publicDetail(method: "REST" | "GraphQL" | "MCP") {
        if (method === "REST") {
          const response = await protocolRuntime.request(() =>
            getYoungEventDetailRoute(
              new Request(
                `https://example.test/api/catalog/young-events/${youngId}`,
              ),
              { youngId },
            ),
          );
          expect(response.status).toBe(200);
          return (await response.json()) as Record<string, unknown>;
        }
        if (method === "GraphQL") {
          const response = await protocolRuntime.request(() =>
            createGraphqlYoga(false).fetch(
              "https://example.test/api/graphql",
              {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  query: `query($id: String!) { catalog { youngEvent(youngId: $id) { youngId description participationNotes rawJson module activityLevel form sponsor contactName contactTel hours duration serviceHour sumHours sumPersons partakeNum favCount limitNum status activityStatusCode signupStatusCode requiresSignup isActive startAt endAt places { placeInfo placeSt placeEt } } } }`,
                  variables: { id: youngId },
                }),
              },
              { locals: { locale: "zh-cn" }, principal: { kind: "anonymous" } },
            ),
          );
          const gql = await response.json();
          expect(gql.errors).toBeUndefined();
          return gql.data.catalog.youngEvent as Record<string, unknown>;
        }
        const mcp = await client.call<{
          found: boolean;
          event: Record<string, unknown>;
        }>("catalog_young_event_get", { youngId, mode: "full" });
        expect(mcp.found).toBe(true);
        return mcp.event;
      }
      await db.youngEvent.create({
        data: {
          youngId,
          name: upstream.itemName,
          description,
          participationNotes: notes,
          module: upstream.module_dictText,
          activityLevel: upstream.activityLevel_dictText,
          form: upstream.form_dictText,
          sponsor: upstream.sponsor_dictText,
          contactName: upstream.linkMan,
          contactTel: upstream.tel,
          hours: upstream.validHour,
          duration: upstream.duration,
          serviceHour: upstream.serviceHour,
          sumHours: upstream.sumHours,
          sumPersons: upstream.sumPersons,
          partakeNum: upstream.partakeNum,
          favCount: upstream.favCount,
          limitNum: upstream.itemLimitNum,
          status: upstream.itemStatus_dictText,
          activityStatusCode: upstream.itemStatus,
          signupStatusCode: upstream.applyStatus,
          requiresSignup: false,
          isActive: true,
          startAt: new Date("2026-09-20T08:30:00+08:00"),
          endAt: new Date("2026-09-20T09:30:00+08:00"),
          places: [rawPlace],
          rawJson: expectedRaw,
        },
      });
      await publicCatalogMcp.initialize();
      const client = publicCatalogMcp.client;

      return {
        youngId,
        client,
        description,
        notes,
        upstream,
        rawPlace,
        expectedRaw,
        publicDetail,
      };
    }),
);
