import type { AppLocale } from "@/i18n/config";
import type { AppSession } from "@/lib/auth/session";

declare global {
  namespace App {
    interface PageState {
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
