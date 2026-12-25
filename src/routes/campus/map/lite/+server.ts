import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
export const GET: RequestHandler = ({ url }) => {
  const params = new URLSearchParams(url.search);
  params.set("mode", "2d");
  redirect(307, "/campus/map?" + params);
};
