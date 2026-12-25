import { loadWeatherPage } from "@/features/weather/server/weather-page-load";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  return loadWeatherPage({
    locals: event.locals,
    request: event.request,
    url: event.url,
  });
};
