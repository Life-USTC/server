<script lang="ts">
import {
  CAMPUS_LABEL_FONT_PX,
  CAMPUS_LABEL_FONT_PX_DESKTOP,
  NODE_R,
} from "./bus-transit-map-constants";
import type { MapStation } from "./bus-transit-map-labels";

export let stations: MapStation[];
</script>

<style>
  .campus-label-primary {
    font-size: var(--campus-desktop);
    stroke-width: 4;
  }
  .campus-label-secondary {
    font-size: 8px;
    stroke-width: 3.5;
  }
  @media (max-width: 767px) {
    .campus-label-primary {
      font-size: var(--campus-mobile);
      stroke-width: 8;
    }
    .campus-label-secondary {
      font-size: 16px;
      stroke-width: 7;
      transform: translateY(11px);
    }
  }
</style>

{#each stations as { campus, position, label } (campus.id)}
  <g
    style:--campus-desktop="{CAMPUS_LABEL_FONT_PX_DESKTOP}px"
    style:--campus-mobile="{CAMPUS_LABEL_FONT_PX}px"
  >
    <circle cx={position.x} cy={position.y} r={NODE_R + 5} fill="var(--background)" stroke="var(--border)" stroke-width="1.5" />
    <circle cx={position.x} cy={position.y} r={NODE_R} fill="var(--card)" stroke="var(--border)" stroke-width="2" />
    <circle cx={position.x} cy={position.y} r={NODE_R - 4} fill="var(--muted)" stroke="var(--muted-foreground)" stroke-width="1.5" />
    <text
      x={label.x}
      y={label.y}
      text-anchor={label.textAnchor}
      class="campus-label-primary fill-current font-semibold"
      data-campus-label={campus.namePrimary}
      paint-order="stroke"
      stroke="var(--card)"
      stroke-linejoin="round"
    >
      {campus.namePrimary}
    </text>
    {#if campus.nameSecondary}
      <text
        x={label.x}
        y={label.y + 11}
        text-anchor={label.textAnchor}
        class="campus-label-secondary fill-muted-foreground"
        paint-order="stroke"
        stroke="var(--card)"
        stroke-linejoin="round"
      >
        {campus.nameSecondary}
      </text>
    {/if}
  </g>
{/each}
