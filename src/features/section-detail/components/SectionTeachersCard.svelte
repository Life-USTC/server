<script lang="ts">
import type {
  SectionPrimaryName,
  SectionTeacherCopy,
  SectionTeacherSummary,
} from "./section-basic-info-types";

let {
  primaryName,
  sectionCopy,
  teachers,
}: {
  primaryName: SectionPrimaryName;
  sectionCopy: SectionTeacherCopy;
  teachers: SectionTeacherSummary[];
} = $props();
const preview = 4;
</script>

{#snippet roster(items: SectionTeacherSummary[])}
  <ul class="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm">
    {#each items as teacher (teacher.id)}
      <li class="min-w-0 [overflow-wrap:anywhere]">
        <a class="block font-medium text-primary-text hover:underline" href={`/catalog/teachers/${teacher.id}`}>
          {primaryName(teacher)}
          {#if primaryName(teacher.teacherTitle)}<span class="ms-1 text-xs font-normal text-muted-foreground">{primaryName(teacher.teacherTitle)}</span>{/if}
          {#if primaryName(teacher.department)}<span class="block text-xs leading-5 font-normal text-muted-foreground">{primaryName(teacher.department)}</span>{/if}
        </a>
      </li>
    {/each}
  </ul>
{/snippet}

<section id="teachers" class="grid min-w-0 scroll-mt-4 gap-3">
  <h2 class="section-heading">{sectionCopy.teachers} <span class="text-sm font-normal text-muted-foreground">{teachers.length}</span></h2>
  {@render roster(teachers.slice(0, preview))}
  {#if teachers.length > preview}
    <details class="group">
      <summary class="min-h-10 cursor-pointer py-2 text-sm text-primary-text">
        <span class="group-open:hidden">{sectionCopy.moreTeachers} ({teachers.length - preview})</span>
        <span class="hidden group-open:inline">{sectionCopy.collapseTeachers}</span>
      </summary>
      {@render roster(teachers.slice(preview))}
    </details>
  {/if}
</section>
