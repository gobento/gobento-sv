<!-- src/lib/components/analytics/PeakHoursChart.svelte -->
<!-- layerchart is heavy; the analytics page imports this file lazily. -->
<script lang="ts">
	import { Chart, Svg, Area, Axis, Highlight, Tooltip } from 'layerchart';
	import { scaleLinear } from 'd3-scale';

	interface Point {
		hour: string;
		pickups: number;
	}

	interface Props {
		data: Point[];
	}

	let { data }: Props = $props();
</script>

<figure>
	<div class="h-56 sm:h-64" aria-hidden="true">
		<Chart
			{data}
			x="hour"
			y="pickups"
			yScale={scaleLinear()}
			yDomain={[0, null]}
			yNice
			padding={{ left: 16, bottom: 24, top: 8, right: 8 }}
			tooltipContext={{ mode: 'bisect-x' }}
		>
			<Svg>
				<Area line={{ class: 'stroke-info stroke-2' }} fill="transparent" />
				<Axis
					placement="left"
					grid
					rule={{ class: 'stroke-base-content/10' }}
					labelProps={{ class: 'text-xs fill-base-content/60' }}
				/>
				<Axis
					placement="bottom"
					rule={{ class: 'stroke-base-content/10' }}
					labelProps={{ class: 'text-xs fill-base-content/60' }}
				/>
				<Highlight points lines />
			</Svg>
			<Tooltip.Root>
				{#snippet children({ data: point })}
					<Tooltip.Header>{point.hour}</Tooltip.Header>
					<Tooltip.List>
						<Tooltip.Item label="Pickups" value={point.pickups} />
					</Tooltip.List>
				{/snippet}
			</Tooltip.Root>
		</Chart>
	</div>
	<table class="sr-only">
		<caption>Pickups by hour of day</caption>
		<thead><tr><th>Hour</th><th>Pickups</th></tr></thead>
		<tbody>
			{#each data as point (point.hour)}
				<tr><td>{point.hour}</td><td>{point.pickups}</td></tr>
			{/each}
		</tbody>
	</table>
</figure>
