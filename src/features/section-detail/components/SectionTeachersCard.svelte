<script lang="ts">
import type {
  SectionPrimaryName,
  SectionTeacherCopy,
  SectionTeacherName,
  SectionTeacherSummary,
} from "./section-basic-info-types";

export let primaryName: SectionPrimaryName;
export let sectionCopy: SectionTeacherCopy;
export let teacherName: SectionTeacherName;
export let teachers: SectionTeacherSummary[];
</script>

<section id="teachers" class="grid scroll-mt-4 gap-1 py-3">
  <h2 class="text-sm font-semibold">{sectionCopy.teachers}</h2>
  {#if teachers.length > 0}
    <ul class="grid gap-1.5 text-sm [overflow-wrap:anywhere]">
      {#each teachers as teacher (teacher.id)}
        {@const details = [primaryName(teacher.teacherTitle), primaryName(teacher.department)].filter(Boolean).join(' · ')}
        <li class="flex min-w-0 flex-wrap items-baseline gap-x-2 @max-[18rem]/section-context:grid">
          <a
            class="inline-flex min-h-6 items-center font-medium text-primary-text underline-offset-4 hover:underline"
            href={`/catalog/teachers/${teacher.id}`}
          >{teacherName(teacher)}</a>
          {#if details}<span class="text-xs text-muted-foreground">{details}</span>{/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="text-muted-foreground text-sm">{sectionCopy.noTeachersListed}</p>
  {/if}
</section>
