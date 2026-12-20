<!-- src/routes/(dock)/profile/+page.svelte -->
<script lang="ts">
	import TelegramConnect from '#lib/components/account/TelegramConnect.svelte';
	import { resolve } from '$app/paths';
	import type { Component, Snippet } from 'svelte';
	import type { PageData } from './$types';
	import IconUser from '~icons/fluent/person-24-regular';
	import IconBuilding from '~icons/fluent/building-24-regular';
	import IconHeart from '~icons/fluent/heart-24-regular';
	import IconHeartFilled from '~icons/fluent/heart-24-filled';
	import IconShield from '~icons/fluent/shield-24-regular';
	import IconEdit from '~icons/fluent/edit-24-regular';
	import IconCalendar from '~icons/fluent/calendar-24-regular';
	import IconInfo from '~icons/fluent/info-24-regular';
	import IconMail from '~icons/fluent/mail-24-regular';
	import IconLocation from '~icons/fluent/location-24-regular';
	import IconWallet from '~icons/fluent/wallet-24-regular';
	import IconLeaf from '~icons/fluent/leaf-24-regular';
	import IconSignOut from '~icons/fluent/sign-out-24-regular';
	import IconChevronRight from '~icons/fluent/chevron-right-24-regular';
	import IconReceipt from '~icons/fluent/receipt-24-regular';
	import IconCheck from '~icons/fluent/checkmark-circle-24-filled';
	import IconSend from '~icons/fluent/send-24-regular';
	import IconStar from '~icons/fluent/star-24-filled';
	import IconHome from '~icons/fluent/home-24-regular';
	import IconTag from '~icons/fluent/tag-24-regular';
	import IconChart from '~icons/fluent/data-trending-24-regular';
	import IconPeople from '~icons/fluent/people-team-24-regular';
	import IconBag from '~icons/fluent/shopping-bag-24-regular';
	import FluentBuildingShop24Regular from '~icons/fluent/building-shop-24-regular';
	import { formatDate } from '#lib/util.js';
	import OptimizedLogoImage from '#lib/components/images/OptimizedLogoImage.svelte';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	const canEdit = $derived(
		data.account.accountType === 'business' ||
			data.account.accountType === 'charity' ||
			data.account.accountType === 'user'
	);

	const hasProfile = $derived(data.profile !== null);
	const isBusiness = $derived(data.account.accountType === 'business');
	const isCharity = $derived(data.account.accountType === 'charity');
	const isUser = $derived(data.account.accountType === 'user');
	const isAdmin = $derived(data.account.accountType === 'admin');
	const isModerator = $derived(data.account.accountType === 'moderator');
	const isEmployee = $derived(data.account.accountType === 'employee');

	// The profile's shape depends on the account type.
	const orgProfile = $derived(data.profile && 'name' in data.profile ? data.profile : null);
	const businessProfile = $derived(
		data.profile && 'businessType' in data.profile ? data.profile : null
	);
	const userProfile = $derived(
		data.profile && 'preferredPaymentMethod' in data.profile ? data.profile : null
	);
	const verification = $derived(
		data.profile && 'verificationStatus' in data.profile
			? {
					status: data.profile.verificationStatus,
					notes: 'verificationNotes' in data.profile ? data.profile.verificationNotes : null
				}
			: null
	);

	/** "demo-user@example.com" -> "Demo User": never show the domain as a name. */
	const nameFromEmail = $derived(
		data.account.email
			.split('@')[0]
			.replace(/[._-]+/g, ' ')
			.split(' ')
			.filter(Boolean)
			.map((word) => word[0].toUpperCase() + word.slice(1))
			.join(' ') || 'Your account'
	);
	const initials = $derived(
		nameFromEmail
			.split(' ')
			.map((word) => word[0])
			.join('')
			.slice(0, 2)
			.toUpperCase()
	);

	const businessTypeLabels: Record<string, string> = {
		bakery: 'Bakery',
		restaurant: 'Restaurant',
		cafe: 'Café',
		grocery: 'Grocery Store',
		supermarket: 'Supermarket',
		hotel: 'Hotel',
		catering: 'Catering',
		other: 'Other'
	};

	function getAccountTypeConfig(type: string) {
		switch (type) {
			case 'business':
				return {
					icon: IconBuilding,
					label: 'Business Account',
					emptyMessage: 'Complete your profile to start offering surprise bags'
				};
			case 'charity':
				return {
					icon: IconHeart,
					label: 'Charity Account',
					emptyMessage: 'Complete your profile to connect with supporters'
				};
			case 'moderator':
				return { icon: IconShield, label: 'Moderator', emptyMessage: '' };
			case 'employee':
				return { icon: IconUser, label: 'Staff Member', emptyMessage: '' };
			case 'admin':
				return { icon: IconShield, label: 'Administrator', emptyMessage: '' };
			default:
				return { icon: IconUser, label: 'User Account', emptyMessage: '' };
		}
	}

	const config = $derived(getAccountTypeConfig(data.account.accountType));
	const displayName = $derived(orgProfile?.name ?? nameFromEmail);

	// Format wallet address for display (show first 6 and last 4 characters)
	function formatWalletAddress(address: string): string {
		if (!address) return '';
		if (address.length <= 10) return address;
		return `${address.slice(0, 6)}...${address.slice(-4)}`;
	}

	function currencySymbol(currency: string): string {
		return currency === 'EUR' ? '€' : `${currency} `;
	}

	const paymentMethod = $derived.by(() => {
		if (userProfile?.preferredPaymentMethod === 'iban') {
			return {
				label: 'Bank Transfer (IBAN)',
				detail: formatWalletAddress(userProfile.ibanNumber ?? '')
			};
		}
		if (userProfile?.preferredPaymentMethod === 'tether') {
			return {
				label: 'USDT (ERC-20)',
				detail: formatWalletAddress(userProfile.tetherAddress ?? '')
			};
		}
		if (data.wallet?.ibanEnabled) {
			return {
				label: 'Bank Transfer (IBAN)',
				detail: formatWalletAddress(data.wallet.ibanNumber ?? '')
			};
		}
		if (data.wallet?.tetherEnabled) {
			return {
				label: 'USDT (ERC-20)',
				detail: formatWalletAddress(data.wallet.tetherAddress ?? '')
			};
		}
		return null;
	});

	interface Shortcut {
		href: string;
		label: string;
		hint: string;
		icon: Component;
	}

	/** The destinations this account actually uses, minus this page itself. */
	const shortcuts = $derived.by<Shortcut[]>(() => {
		if (isUser) {
			return [
				{
					href: resolve('/(dock)/reservations'),
					label: 'Orders & receipts',
					hint: `${data.userImpact?.activeReservations ?? 0} active · ${data.userImpact?.receiptCount ?? 0} receipts`,
					icon: IconReceipt
				},
				{
					href: resolve('/(dock)/favorites'),
					label: 'Favourite shops',
					hint: `${data.userImpact?.favorites ?? 0} saved`,
					icon: IconHeartFilled
				},
				{
					href: resolve('/(dock)/impact'),
					label: 'Your impact',
					hint: 'Meals, money and CO₂',
					icon: IconLeaf
				},
				{
					href: resolve('/(dock)/discover'),
					label: 'Discover offers',
					hint: 'Rescue something nearby',
					icon: IconLocation
				}
			];
		}
		if (isBusiness) {
			return [
				{
					href: resolve('/(dock)/dashboard'),
					label: 'Dashboard',
					hint: 'Today and how you are doing',
					icon: IconHome
				},
				{
					href: resolve('/(dock)/offers'),
					label: 'Offers',
					hint: `${data.orgStats?.activeOffers ?? 0} active`,
					icon: IconTag
				},
				{
					href: resolve('/(dock)/locations'),
					label: 'Locations',
					hint: `${data.orgStats?.locations ?? 0} shops`,
					icon: IconLocation
				},
				{
					href: resolve('/(dock)/analytics'),
					label: 'Analytics',
					hint: 'Views and conversions',
					icon: IconChart
				},
				{
					href: resolve('/(dock)/team'),
					label: 'Team',
					hint: `${data.orgStats?.team ?? 0} people`,
					icon: IconPeople
				}
			];
		}
		if (isCharity) {
			return [
				{
					href: resolve('/(dock)/donations'),
					label: 'Donations',
					hint: `${data.charityStats?.activeGifts ?? 0} active gifts`,
					icon: IconHeartFilled
				},
				{
					href: resolve('/(dock)/reservations'),
					label: 'Pickups',
					hint: `${data.charityStats?.collected ?? 0} collected so far`,
					icon: IconBag
				},
				{
					href: resolve('/(dock)/discover'),
					label: 'Discover offers',
					hint: 'Find surplus nearby',
					icon: IconLocation
				},
				{
					href: resolve('/(dock)/team'),
					label: 'Team',
					hint: 'Who collects for you',
					icon: IconPeople
				}
			];
		}
		if (isAdmin) {
			return [
				{
					href: resolve('/(dock)/admin'),
					label: 'Admin overview',
					hint: 'The platform at a glance',
					icon: IconShield
				},
				{
					href: resolve('/(dock)/admin/accounts'),
					label: 'Accounts',
					hint: 'People and organisations',
					icon: IconUser
				},
				{
					href: resolve('/(dock)/moderation'),
					label: 'Moderation',
					hint: 'The review queue',
					icon: IconShield
				}
			];
		}
		if (isModerator) {
			return [
				{
					href: resolve('/(dock)/moderation'),
					label: 'Moderation',
					hint: 'The review queue',
					icon: IconShield
				}
			];
		}
		if (isEmployee) {
			return [
				{
					href: resolve('/(dock)/shift'),
					label: 'Shift',
					hint: 'Pack and hand over',
					icon: IconBag
				}
			];
		}
		return [];
	});
</script>

<svelte:head>
	<title>Profile · GoBento</title>
</svelte:head>

{#snippet infoItem(Icon: Component, label: string, value: string, action: Snippet | null)}
	<div class="flex items-center gap-3 rounded-2xl border border-base-300 bg-base-100 p-4">
		<div
			class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
		>
			<Icon class="size-5" />
		</div>
		<div class="min-w-0 flex-1">
			<p class="text-[11px] font-semibold tracking-wide text-base-content/50 uppercase">{label}</p>
			<p class="truncate font-semibold">{value}</p>
		</div>
		{#if action}{@render action()}{/if}
	</div>
{/snippet}

{#snippet paymentEdit()}
	<a href={resolve('/(dock)/profile/edit')} class="btn gap-1.5 btn-ghost btn-sm">
		<IconEdit class="size-4" />
		Edit
	</a>
{/snippet}

{#snippet statTile(href: string, value: number | string, label: string)}
	<a
		{href}
		class="surface pressable flex flex-col items-center justify-center gap-0.5 px-2 py-3 text-center"
	>
		<span class="tabular text-2xl leading-none font-extrabold">{value}</span>
		<span class="text-[11px] font-semibold tracking-wide text-base-content/55 uppercase"
			>{label}</span
		>
	</a>
{/snippet}

<div class="page-narrow space-y-6">
	<!-- Identity: one hero for every account type -->
	<header class="surface card overflow-hidden">
		<div class="relative h-24 bg-linear-to-br from-primary via-primary to-accent sm:h-28">
			{#if canEdit}
				<a
					href={resolve('/(dock)/profile/edit')}
					class="absolute top-3 end-3 flex min-h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25"
					aria-label={hasProfile ? 'Edit profile' : 'Complete profile'}
				>
					<IconEdit class="size-4" />
					<span class="hidden sm:inline">{hasProfile ? 'Edit' : 'Complete'}</span>
				</a>
			{/if}
		</div>

		<div class="-mt-12 flex flex-col items-center px-5 pb-5 text-center">
			<div class="rounded-2xl bg-base-100 p-1 shadow-lg">
				{#if (isBusiness || isCharity) && data.profilePictureUrl}
					<OptimizedLogoImage
						src={data.profilePictureUrl}
						alt="Profile"
						size="lg"
						shape="square"
						priority={true}
					/>
				{:else if isUser}
					<div
						class="flex size-24 items-center justify-center rounded-xl bg-primary/10 text-3xl font-extrabold text-primary"
						aria-hidden="true"
					>
						{initials}
					</div>
				{:else}
					<div class="flex size-24 items-center justify-center rounded-xl bg-base-200">
						<config.icon class="size-12 text-base-content/30" />
					</div>
				{/if}
			</div>

			<h1 class="page-title mt-3">{displayName}</h1>
			<p class="text-sm text-base-content/60">{data.account.email}</p>
			{#if orgProfile?.description}
				<p class="mt-2 max-w-xl text-sm text-base-content/70">{orgProfile.description}</p>
			{:else if canEdit && !hasProfile && (isBusiness || isCharity)}
				<p class="mt-2 text-sm text-base-content/60">{config.emptyMessage}</p>
			{/if}

			<div class="mt-3 flex flex-wrap items-center justify-center gap-2">
				<span class="badge gap-1.5 badge-outline badge-primary">
					<config.icon class="size-3.5" />
					{config.label}
				</span>
				{#if verification?.status === 'pending'}
					<span class="badge gap-1.5 badge-outline badge-warning">
						<IconShield class="size-3.5" />
						Pending verification
					</span>
				{:else if verification?.status === 'verified'}
					<span class="badge gap-1.5 badge-outline badge-success">
						<IconCheck class="size-3.5" />
						Verified
					</span>
				{:else if verification?.status === 'rejected'}
					<span class="badge gap-1.5 badge-outline badge-error">
						<IconShield class="size-3.5" />
						Verification rejected
					</span>
				{/if}
				{#if data.telegram?.connected}
					<span class="badge gap-1.5 badge-outline badge-info">
						<IconSend class="size-3.5" />
						Telegram connected
					</span>
				{/if}
			</div>
		</div>
	</header>

	<!-- Verification detail: only when a moderator's answer needs explaining -->
	{#if verification?.status === 'pending' && (isBusiness || isCharity)}
		<div class="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4">
			<IconShield class="mt-0.5 size-5 shrink-0 text-warning" />
			<p class="text-sm text-base-content/75">
				A moderator is reviewing your {isBusiness ? 'business' : 'charity'}. We'll email you as soon
				as it is verified and ready to go live.
			</p>
		</div>
	{:else if verification?.status === 'rejected' && (isBusiness || isCharity)}
		<div class="flex items-start gap-3 rounded-2xl border border-error/30 bg-error/10 p-4">
			<IconShield class="mt-0.5 size-5 shrink-0 text-error" />
			<div class="text-sm">
				<p class="font-semibold">Verification unsuccessful</p>
				<p class="text-base-content/70">
					{verification.notes ||
						'We could not verify your account with the details provided. Please contact our team for the next steps.'}
				</p>
			</div>
		</div>
	{/if}

	<!-- Impact for customers -->
	{#if isUser && data.userImpact}
		<a
			href={resolve('/(dock)/impact')}
			class="group card overflow-hidden bg-linear-to-br from-success to-accent text-accent-content shadow-sm transition hover:shadow-md"
		>
			<div class="card-body gap-4 p-5">
				<div class="flex items-center justify-between">
					<span class="flex items-center gap-2 font-semibold">
						<IconLeaf class="size-5" />
						Your impact
					</span>
					<IconChevronRight class="size-5 opacity-70 transition group-hover:translate-x-0.5" />
				</div>
				{#if data.userImpact.mealsRescued > 0}
					<div class="grid grid-cols-3 gap-2">
						<div>
							<p class="text-xl font-bold sm:text-2xl">
								{currencySymbol(data.userImpact.currency)}{data.userImpact.moneySaved.toFixed(2)}
							</p>
							<p class="text-xs font-medium text-accent-content/90">Saved</p>
						</div>
						<div>
							<p class="text-xl font-bold sm:text-2xl">{data.userImpact.mealsRescued}</p>
							<p class="text-xs font-medium text-accent-content/90">Meals rescued</p>
						</div>
						<div>
							<p class="text-xl font-bold sm:text-2xl">{data.userImpact.co2Saved} kg</p>
							<p class="text-xs font-medium text-accent-content/90">CO₂ prevented</p>
						</div>
					</div>
				{:else}
					<p class="text-sm text-accent-content">
						Rescue your first meal to start building your impact.
					</p>
				{/if}
			</div>
		</a>
	{/if}

	<!-- Org tally: what the account holds right now -->
	{#if data.orgStats}
		<div class="grid grid-cols-3 gap-3">
			{@render statTile(resolve('/(dock)/offers'), data.orgStats.activeOffers, 'Active offers')}
			{@render statTile(resolve('/(dock)/locations'), data.orgStats.locations, 'Locations')}
			{@render statTile(resolve('/(dock)/team'), data.orgStats.team, 'Team')}
		</div>
	{:else if data.charityStats}
		<div class="grid grid-cols-2 gap-3">
			{@render statTile(
				resolve('/(dock)/donations'),
				data.charityStats.activeGifts,
				'Active gifts'
			)}
			{@render statTile(resolve('/(dock)/reservations'), data.charityStats.collected, 'Collected')}
		</div>
	{/if}

	<!-- Account facts -->
	<section class="space-y-2">
		<h2 class="px-1 text-xs font-semibold tracking-wide text-base-content/50 uppercase">Account</h2>

		{@render infoItem(IconMail, 'Email address', data.account.email, null)}
		{@render infoItem(
			IconCalendar,
			isAdmin ? 'Admin since' : 'Member since',
			formatDate(data.account.createdAt),
			null
		)}
		{#if businessProfile}
			{@render infoItem(
				FluentBuildingShop24Regular,
				'Business type',
				businessTypeLabels[businessProfile.businessType] || businessProfile.businessType,
				null
			)}
			{@render infoItem(IconLocation, 'Country', businessProfile.country, null)}
		{/if}
		{#if isCharity && orgProfile}
			{@render infoItem(IconLocation, 'Country', orgProfile.country, null)}
		{/if}
		{#if isAdmin}
			{@render infoItem(IconShield, 'Access level', 'Full access', null)}
		{/if}

		{#if paymentMethod && (isUser || isBusiness)}
			{@render infoItem(
				IconWallet,
				'Payment method',
				`${paymentMethod.label}${paymentMethod.detail ? ` · ${paymentMethod.detail}` : ''}`,
				paymentEdit
			)}
		{/if}
	</section>

	<!-- Shortcuts -->
	{#if shortcuts.length > 0}
		<section class="space-y-2">
			<h2 class="px-1 text-xs font-semibold tracking-wide text-base-content/50 uppercase">
				Shortcuts
			</h2>
			<ul class="grid gap-2 sm:grid-cols-2">
				{#each shortcuts as shortcut (shortcut.href)}
					{@const ShortcutIcon = shortcut.icon}
					<li>
						<a href={shortcut.href} class="surface pressable flex h-full items-center gap-3 p-3.5">
							<span
								class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
							>
								<ShortcutIcon class="size-4.5" />
							</span>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-bold">{shortcut.label}</span>
								<span class="block truncate text-xs text-base-content/55">{shortcut.hint}</span>
							</span>
							<IconChevronRight class="size-4 shrink-0 text-base-content/35" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<!-- Writing a review is a shortcut of its own for customers -->
	{#if isUser && data.userImpact?.reviewsWritten}
		<p class="px-1 text-xs text-base-content/50">
			You have written {data.userImpact.reviewsWritten}
			{data.userImpact.reviewsWritten === 1 ? 'review' : 'reviews'}.
			<IconStar class="inline size-3 text-warning" /> Thanks - it helps the next person.
		</p>
	{/if}

	{#if data.telegram}
		<TelegramConnect telegram={data.telegram} />
	{/if}

	<!-- Everything else -->
	<section class="space-y-1">
		<h2 class="px-1 pb-2 text-xs font-semibold tracking-wide text-base-content/50 uppercase">
			More
		</h2>
		<a
			href={resolve('/(public)/about')}
			class="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-base-content/70 transition-colors hover:bg-base-200"
		>
			<IconInfo class="size-5" />
			<span class="flex-1">About & Legal</span>
			<IconChevronRight class="size-4 text-base-content/40" />
		</a>
		<a
			href={resolve('/(public)/contact')}
			class="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-base-content/70 transition-colors hover:bg-base-200"
		>
			<IconMail class="size-5" />
			<span class="flex-1">Contact</span>
			<IconChevronRight class="size-4 text-base-content/40" />
		</a>

		<div class="my-1 border-t border-base-200"></div>

		<a
			href={resolve('/(public)/auth/logout')}
			class="flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-error/80 transition-colors hover:bg-error/10 hover:text-error"
		>
			<IconSignOut class="size-5" />
			<span class="flex-1">Logout</span>
			<IconChevronRight class="size-4 opacity-40" />
		</a>
	</section>
</div>
