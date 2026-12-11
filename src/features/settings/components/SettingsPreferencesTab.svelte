<script lang="ts">
import { getShellTheme } from "#lib/components/shell/app-shell-actions.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import { setClientLocale } from "#lib/locale/client-locale.js";
import type { AppLocale } from "@/i18n/config";
import type { SettingsCopy } from "./settings-component-types";

let { copy, locale }: { copy: SettingsCopy; locale: AppLocale } = $props();
const theme = getShellTheme();

function selectTheme(value: string) {
  if (value === "system" || value === "light" || value === "dark") {
    theme.setMode(value);
  }
}

function selectLocale(value: string) {
  if (value !== "zh-cn" && value !== "en-us") return;

  void setClientLocale({
    currentLocale: locale,
    locale: value,
    onBeforeRequest: () => {},
  });
}
</script>

<section
  aria-label={copy.settings.preferences.title}
  class="grid gap-5"
>
  <Field.Group>
    <Field.Field orientation="responsive">
      <Field.Content>
        <Field.Title id="settings-appearance-label">
          {copy.settings.preferences.appearance.title}
        </Field.Title>
        <Field.Description>
          {copy.settings.preferences.appearance.description}
        </Field.Description>
      </Field.Content>
      <ToggleGroup.Root
        aria-labelledby="settings-appearance-label"
        class="grid w-full grid-cols-3"
        spacing={2}
        required
        value={theme.mode}
        variant="outline"
        onValueChange={selectTheme}
      >
        <ToggleGroup.Item class="w-full" value="system">
          {copy.theme.system}
        </ToggleGroup.Item>
        <ToggleGroup.Item class="w-full" value="light">
          {copy.theme.light}
        </ToggleGroup.Item>
        <ToggleGroup.Item class="w-full" value="dark">
          {copy.theme.dark}
        </ToggleGroup.Item>
      </ToggleGroup.Root>
    </Field.Field>

    <Field.Field orientation="responsive">
      <Field.Content>
        <Field.Title id="settings-language-label">
          {copy.settings.preferences.language.title}
        </Field.Title>
        <Field.Description>
          {copy.settings.preferences.language.description}
        </Field.Description>
      </Field.Content>
      <ToggleGroup.Root
        aria-labelledby="settings-language-label"
        class="grid w-full grid-cols-2"
        spacing={2}
        required
        value={locale}
        variant="outline"
        onValueChange={selectLocale}
      >
        <ToggleGroup.Item class="w-full" value="zh-cn">
          {copy.language.chinese}
        </ToggleGroup.Item>
        <ToggleGroup.Item class="w-full" value="en-us">
          {copy.language.english}
        </ToggleGroup.Item>
      </ToggleGroup.Root>
    </Field.Field>
  </Field.Group>
</section>
