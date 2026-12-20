<script lang="ts">
import { modelIcons } from "#lib/model-icons.js";
import type {
  SectionPrimaryName,
  SectionTeacherCopy,
  SectionTeacherName,
  SectionTeacherSummary,
} from "./section-basic-info-types";

let {
  primaryName,
  sectionCopy,
  teacherName,
  teachers,
}: {
  primaryName: SectionPrimaryName;
  sectionCopy: SectionTeacherCopy;
  teacherName: SectionTeacherName;
  teachers: SectionTeacherSummary[];
} = $props();
const TeacherIcon = modelIcons.teacher;
</script>

<section id="teachers" class="grid min-w-0 scroll-mt-4 items-baseline gap-x-4 gap-y-1.5 @min-[28rem]/section-context:grid-cols-[8rem_minmax(0,1fr)]">
  <h3 class="text-sm font-semibold">{sectionCopy.teachers}</h3>
  {#if teachers.length > 0}
    <ul class="grid gap-1.5 text-sm [overflow-wrap:anywhere]">
      {#each teachers as teacher (teacher.id)}
        {@const details = [primaryName(teacher.teacherTitle), primaryName(teacher.department)].filter(Boolean).join(' · ')}
        <li class="flex min-w-0 flex-wrap items-baseline gap-x-2 @max-[18rem]/section-context:grid">
          <a
            class="inline-flex min-h-6 items-baseline gap-1 font-medium text-primary-text underline-offset-4 hover:underline"
            href={`/catalog/teachers/${teacher.id}`}
          ><TeacherIcon class="size-4 shrink-0 self-center" aria-hidden="true" /><span>{teacherName(teacher)}</span></a>
          {#if details}<span class="text-xs text-muted-foreground">{details}</span>{/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="text-muted-foreground text-sm">{sectionCopy.noTeachersListed}</p>
  {/if}
</section>
