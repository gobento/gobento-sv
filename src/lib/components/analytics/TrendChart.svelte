<!-- src/lib/components/analytics/TrendChart.svelte -->
<!-- layerchart is heavy; the analytics page imports this file lazily. -->
<script lang="ts">
	import { Chart, Svg, Area, Axis, Highlight, Tooltip } from 'layerchart';
	import { scaleLinear, scaleTime } from 'd3-scale';
	import { formatDate, formatDayMonth } from '#lib/dates.js';

	interface Point {
		date: Date;
		count: number;
		revenue: number;
	}

	interface Props {
		data: Point[];
		/** Which value the line shows. */
		metric: 'count' | 'revenue';
		color?: 'primary' | 'success';
	}

	let { data, metric, color = 'primary' }: Props = $props();

	const euro = (value: number, decimals = 0) =>
		value.toLocaleString('de-DE', {
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals
		});

	const stroke = $derived(color === 'success' ? 'stroke-success' : 'stroke-primary');
</script>

<figure>
	<div class="h-56 sm:h-64" aria-hidden="true">
		<Chart
			{data}
			x="date"
			xScale={scaleTime()}
			y={metric}
			yScale={scaleLinear()}
			yDomain={[0, null]}
			yNice
			padding={{ left: 16, bottom: 24, top: 8 }}
			tooltipContext={{ mode: 'bisect-x' }}
		>
			<Svg>
				<Area line={{ class: `${stroke} stroke-2` }} fill="transparent" />
				<Axis
					placement="left"
					grid
					rule={{ class: 'stroke-base-content/10' }}
					labelProps={{ class: 'text-xs fill-base-content/60' }}
					format={metric === 'revenue' ? (value: number) => `€${euro(value)}` : undefined}
				/>
				<Axis
					placement="bottom"
					format={formatDayMonth}
					rule={{ class: 'stroke-base-content/10' }}
					labelProps={{ class: 'text-xs fill-base-content/60' }}
				/>
				<Highlight points lines />
			</Svg>
			<Tooltip.Root>
				{#snippet children({ data: point })}
					<Tooltip.Header>{formatDate(point.date)}</Tooltip.Header>
					<Tooltip.List>
						{#if metric === 'count'}
							<Tooltip.Item label="Reservations" value={point.count} />
						{/if}
						<Tooltip.Item label="Revenue" value={`€${euro(point.revenue, 2)}`} />
					</Tooltip.List>
				{/snippet}
			</Tooltip.Root>
		</Chart>
	</div>
	<table class="sr-only">
		<caption>{metric === 'count' ? 'Reservations' : 'Revenue'} per day</caption>
		<thead><tr><th>Date</th><th>{metric === 'count' ? 'Reservations' : 'Revenue'}</th></tr></thead>
		<tbody>
			{#each data as point (point.date.getTime())}
				<tr>
					<td>{formatDate(point.date)}</td>
					<td>{metric === 'count' ? point.count : `€${euro(point.revenue, 2)}`}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</figure>
