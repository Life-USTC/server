import type { AppLocale } from "@/i18n/config";
import type { AppSession } from "@/lib/auth/session";

declare global {
  namespace App {
    interface PageState {
      atlas?: string;
      level?: number;
      venuePage?: boolean;
      mapView?: import("@/features/campus-map/engine/atlas-types").MapReturnView;
      returnView?:
        | import("@/features/campus-map/engine/atlas-types").MapReturnView
        | null;
      assistantDraft?: { owner: string; query: string };
      todoSource?: import("@/features/todos/lib/source").TodoSource;
    }
    interface Error {
      catalogSearch?: {
        label: string;
        minlength: number;
        maxlength: number;
        submit: string;
        browse: string;
      };
    }
    interface Locals {
      authUser: AppSession["user"] | null;
      locale: AppLocale;
      publicSsr: boolean;
      requestId: string;
    }
  }
}
