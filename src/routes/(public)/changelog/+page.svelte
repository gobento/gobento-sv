<!-- src/routes/(public)/changelog/+page.svelte -->
<script lang="ts">
	import type { PageData } from './$types';
	import PublicPage from '#lib/components/account/PublicPage.svelte';
	import Seo from '#lib/components/layout/Seo.svelte';
	import { parseInline, type ChangeKind } from '#lib/changelog.js';

	let { data }: { data: PageData } = $props();

	const tone: Record<ChangeKind, string> = {
		added: 'badge-success',
		changed: 'badge-info',
		deprecated: 'badge-warning',
		removed: 'badge-error',
		fixed: 'badge-warning',
		security: 'badge-neutral'
	};
</script>

<Seo
	title="Changelog · GoBento"
	description="Every notable change to GoBento, from new features to fixes."
/>

<PublicPage
	title="Changelog"
	description="Every notable change to GoBento, newest first."
	eyebrow="Product"
>
	{#if data.releases.length === 0}
		<p class="text-base-content/70">No releases documented yet.</p>
	{:else}
		<ol class="flex flex-col gap-6">
			{#each data.releases as release, index (release.version)}
				<li class="animate-rise-in stagger" style:--i={index}>
					<article class="surface overflow-hidden">
						<header
							class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-base-300/70 bg-base-200/50 px-5 py-4"
						>
							<h2 class="text-lg font-extrabold tracking-tight">
								{release.unreleased ? 'Unreleased' : release.version}
							</h2>
							{#if release.unreleased}
								<span class="badge badge-sm font-bold badge-primary">In progress</span>
							{/if}
							{#if release.date}
								<time
									class="ms-auto text-sm font-semibold text-base-content/55"
									datetime={release.date}
								>
									{release.date}
								</time>
							{/if}
						</header>

						<div class="flex flex-col gap-5 p-5">
							{#each release.groups as group (group.title)}
								<section aria-labelledby={`${release.version}-${group.kind}`}>
									<h3 id={`${release.version}-${group.kind}`} class="mb-2">
										<span class="badge {tone[group.kind]} badge-sm font-bold uppercase">
											{group.title}
										</span>
									</h3>
									<ul class="flex flex-col gap-1.5 ps-1">
										{#each group.items as item, itemIndex (itemIndex)}
											<li class="flex gap-2.5 text-sm leading-relaxed text-base-content/80">
												<span class="mt-2 size-1.5 shrink-0 rounded-full bg-base-content/30"></span>
												<span>
													{#each parseInline(item) as segment, segmentIndex (segmentIndex)}
														{#if segment.type === 'code'}
															<code class="rounded-md bg-base-200 px-1.5 py-0.5 text-xs"
																>{segment.text}</code
															>
														{:else if segment.type === 'bold'}
															<strong class="font-bold text-base-content">{segment.text}</strong>
														{:else if segment.type === 'link'}
															<!-- eslint-disable svelte/no-navigation-without-resolve -- external markdown links -->
															<a
																class="link font-semibold link-primary"
																href={segment.href}
																rel="noreferrer"
																target="_blank">{segment.text}</a
															><!-- eslint-enable svelte/no-navigation-without-resolve -->
														{:else}
															{segment.text}
														{/if}
													{/each}
												</span>
											</li>
										{/each}
									</ul>
								</section>
							{/each}
						</div>
					</article>
				</li>
			{/each}
		</ol>
	{/if}
</PublicPage>
