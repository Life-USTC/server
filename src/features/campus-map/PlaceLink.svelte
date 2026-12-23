<script lang="ts" module>
type Floor = {
  outline: number[][];
  rooms: Record<string, { ring: number[][] }>;
};
let indoor: Promise<Record<string, Record<string, Floor>>> | undefined;
async function preview(id: string, code: string) {
  indoor ??= fetch("/atlas/indoor.json").then((r) => r.json());
  try {
    const floor = Object.values((await indoor)[id] ?? {}).find((f) =>
      Object.hasOwn(f.rooms, code),
    );
    if (!floor) return;
    const xs = floor.outline.map((p) => p[0]),
      ys = floor.outline.map((p) => -p[1]);
    const x = Math.min(...xs) - 3,
      y = Math.min(...ys) - 3;
    return {
      floor,
      box: [x, y, Math.max(...xs) - x + 3, Math.max(...ys) - y + 3].join(" "),
    };
  } catch {
    indoor = undefined;
    return;
  }
}
function points(ring: number[][]) {
  return ring.map(([x, y]) => [x, -y].join(",")).join(" ");
}
</script>
<script lang="ts">
import MapPin from "@lucide/svelte/icons/map-pin";
import type { destination } from "./server/locations";
let {target,label,card=false}:{target:NonNullable<ReturnType<typeof destination>>;label?:string;card?:boolean}=$props();
let plan=$state<ReturnType<typeof preview>>();
function prepare(){if(target.room)plan=preview(target.id,target.room)}
</script>
{#snippet thumbnail()}
 {#if target.site && target.tile}
 <span class="tile" class:compact={card}>
 <img alt="" src={`/atlas/sites/${target.site}.webp`} loading="lazy" style:left={`calc(50% - ${target.tile[0]}px)`} style:top={`calc(50% - ${target.tile[1]}px)`}/>
 <MapPin size={18} fill="white" class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full"/>
 </span>
 {/if}
{/snippet}
<a class="place-link inline-flex items-center gap-1 text-primary-text hover:underline" href={target.href} onfocus={prepare} onpointerenter={prepare}>
 {#if card}{@render thumbnail()}{:else}<MapPin size={15} aria-hidden="true"/>{/if}
 {label||target.name}
 {#if !card && target.site}
 <span class="preview" aria-hidden="true">
 {#await plan}
 {@render thumbnail()}
 {:then result}
 {#if result}
 <svg viewBox={result.box} width="100%" height="120">
 <polygon points={points(result.floor.outline)} fill="#fff8e9" stroke="#b5aa95"/>
 {#each Object.entries(result.floor.rooms) as [code,room] (code)}
 <polygon points={points(room.ring)} fill={code===target.room?"#008488":"#d4ebe7"} stroke="#84ada8" stroke-width=".35"/>
 {/each}
 </svg>
 {:else}{@render thumbnail()}{/if}
 {/await}
 {target.name}
 </span>
 {/if}
</a>
<style>
.place-link{position:relative}
.preview{display:none;position:absolute;bottom:100%;left:0;z-index:10;width:min(14rem,55vw);border-radius:.6rem;padding:.4rem;background:var(--card);box-shadow:0 2px 15px #0002}
.tile{display:block;position:relative;overflow:hidden;height:7rem;border-radius:.4rem;background:#e8f1e6}
.tile.compact{height:5rem;width:8rem}
.tile img{position:absolute;max-width:none}
.place-link:is(:hover,:focus-visible) .preview{display:block}
</style>
