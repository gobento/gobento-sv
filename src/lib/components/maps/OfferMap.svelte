<!-- src/lib/components/maps/OfferMap.svelte -->
<!-- Leaflet map of offers, loaded only after mount so the page shell paints first. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		addBaseLayer,
		loadLeaflet,
		pinIcon,
		youAreHereIcon,
		type LeafletModule
	} from './leaflet';

	interface Props {
		/** Offer id plus its coordinates; the parent decides what a click means. */
		offers: { id: string; lat: number; lon: number }[];
		center: [number, number];
		zoom?: number;
		userLocation?: { lat: number; lon: number } | null;
		onselect?: (id: string) => void;
		class?: string;
	}

	let {
		offers,
		center,
		zoom = 11,
		userLocation = null,
		onselect,
		class: className = ''
	}: Props = $props();

	let element = $state<HTMLDivElement | null>(null);
	let ready = $state(false);
	let L: LeafletModule | undefined;
	let map: import('leaflet').Map | undefined;
	let group: import('leaflet').LayerGroup | undefined;
	let userGroup: import('leaflet').LayerGroup | undefined;

	onMount(() => {
		let disposed = false;
		loadLeaflet().then((leaflet) => {
			if (disposed || !element) return;
			L = leaflet;
			map = leaflet.map(element, {
				center,
				zoom,
				minZoom: 1,
				maxZoom: 18
			});
			addBaseLayer(leaflet, map);
			group = leaflet.layerGroup().addTo(map);
			userGroup = leaflet.layerGroup().addTo(map);
			ready = true;
		});
		return () => {
			disposed = true;
			map?.remove();
			map = undefined;
			group = undefined;
			userGroup = undefined;
			ready = false;
		};
	});

	// Redraw the pins whenever the offers or the user location change.
	$effect(() => {
		const pins = offers;
		const me = userLocation;
		if (!ready || !L || !group || !userGroup) return;

		group.clearLayers();
		for (const pin of pins) {
			const marker = L.marker([pin.lat, pin.lon], { icon: pinIcon(L) }).addTo(group);
			if (onselect) marker.on('click', () => onselect(pin.id));
		}

		userGroup.clearLayers();
		if (me) L.marker([me.lat, me.lon], { icon: youAreHereIcon(L) }).addTo(userGroup);
	});

	// Follow a newly chosen centre without rebuilding the map.
	$effect(() => {
		const next = center;
		const level = zoom;
		if (!ready || !map) return;
		map.setView(next, level);
	});
</script>

<div bind:this={element} class={className} aria-label="Offers on a map" role="application"></div>
