/// <reference lib="webworker" />
// src/service-worker.ts
// SvelteKit compiles this into the app's service worker (scheduled notifications,
// image cache and the ntfy subscription).
const sw = self as unknown as ServiceWorkerGlobalScope;

interface ScheduledNotification {
	id: string;
	title: string;
	body: string;
	scheduledTime: number;
	data?: Record<string, unknown>;
	icon?: string;
	badge?: string;
	tag?: string;
	requireInteraction?: boolean;
	vibrate?: number[];
	shown: boolean;
	createdAt: number;
}

interface NtfyMessage {
	event?: string;
	title?: string;
	message?: string;
	id?: string;
	time?: number;
	click?: string;
	actions?: unknown[];
}

/** Shape of the messages the app posts into the service worker. */
interface ClientMessage {
	type?: string;
	id?: string;
	title?: string;
	body?: string;
	scheduledTime?: string | number;
	data?: Record<string, unknown>;
	icon?: string;
	badge?: string;
	tag?: string;
	requireInteraction?: boolean;
	vibrate?: number[];
	topic?: string;
	serverUrl?: string;
}

const DB_NAME = 'scheduled-notifications';
const DB_VERSION = 1;
const STORE_NAME = 'notifications';

const IMAGE_CACHE_NAME = 'image-cache-v1';
const MAX_IMAGE_CACHE_SIZE = 50; // Maximum number of images to cache

// IndexedDB helper functions
async function openDB(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result);

		request.onupgradeneeded = (event) => {
			const db = (event.target as IDBOpenDBRequest).result;
			if (!db.objectStoreNames.contains(STORE_NAME)) {
				const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
				store.createIndex('scheduledTime', 'scheduledTime', { unique: false });
			}
		};
	});
}

async function saveScheduledNotification(
	notification: ScheduledNotification
): Promise<IDBValidKey> {
	const db = await openDB();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, 'readwrite');
		const store = tx.objectStore(STORE_NAME);
		const request = store.put(notification);

		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function getScheduledNotifications(): Promise<ScheduledNotification[]> {
	const db = await openDB();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, 'readonly');
		const store = tx.objectStore(STORE_NAME);
		const request = store.getAll();

		request.onsuccess = () => resolve(request.result as ScheduledNotification[]);
		request.onerror = () => reject(request.error);
	});
}

async function deleteScheduledNotification(id: string): Promise<void> {
	const db = await openDB();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, 'readwrite');
		const store = tx.objectStore(STORE_NAME);
		const request = store.delete(id);

		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error);
	});
}

// Image caching utilities
async function cleanupImageCache(): Promise<void> {
	try {
		const cache = await caches.open(IMAGE_CACHE_NAME);
		const keys = await cache.keys();

		if (keys.length > MAX_IMAGE_CACHE_SIZE) {
			// Remove oldest entries (first in, first out)
			const toDelete = keys.slice(0, keys.length - MAX_IMAGE_CACHE_SIZE);
			await Promise.all(toDelete.map((key) => cache.delete(key)));
		}
	} catch (error) {
		console.error('Cache cleanup failed:', error);
	}
}

// Intercept fetch requests for images
sw.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);

	// Invite links: always ask the server. Until the fix of 2026-11-15 the
	// link-preview page for chat bots was served with a one-day public cache
	// under the same URL, and browsers may still hold that bare page.
	if (
		event.request.mode === 'navigate' &&
		url.origin === sw.location.origin &&
		url.pathname.startsWith('/reservations/') &&
		url.searchParams.has('invite')
	) {
		event.respondWith(
			fetch(url.href, { cache: 'no-store', credentials: 'include', redirect: 'manual' }).catch(() =>
				fetch(event.request)
			)
		);
		return;
	}

	// Cache images from Backblaze or image endpoints
	if (
		event.request.destination === 'image' ||
		url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)$/i) ||
		url.hostname.includes('backblazeb2.com') ||
		url.hostname.includes('b2-api.com')
	) {
		event.respondWith(
			caches.open(IMAGE_CACHE_NAME).then(async (cache) => {
				try {
					// Try cache first
					const cached = await cache.match(event.request);
					if (cached) {
						// Return cached version immediately
						return cached;
					}

					// Fetch from network
					const response = await fetch(event.request);

					// Only cache successful responses
					if (response.ok) {
						// Clone the response before caching
						cache.put(event.request, response.clone());

						// Cleanup old entries
						cleanupImageCache();
					}

					return response;
				} catch (error) {
					// If network fails, try to return cached version
					const cached = await cache.match(event.request);
					if (cached) {
						return cached;
					}
					throw error;
				}
			})
		);
		return;
	}
});

// Check and show due notifications. Returns how many are still waiting, so the
// caller can stop the interval once nothing is pending.
async function checkScheduledNotifications(): Promise<number> {
	const now = Date.now();
	const notifications = await getScheduledNotifications();

	for (const notification of notifications) {
		if (notification.scheduledTime <= now && !notification.shown) {
			// `vibrate` is a browser extension of NotificationOptions that the
			// service-worker lib does not declare.
			const options: NotificationOptions & { vibrate?: number[] } = {
				body: notification.body,
				icon: notification.icon || '/icon-192.png',
				badge: notification.badge || '/icon-192.png',
				tag: notification.tag,
				data: notification.data,
				requireInteraction: notification.requireInteraction || false,
				vibrate: notification.vibrate || [200, 100, 200]
			};
			// Show the notification
			await sw.registration.showNotification(notification.title, options);

			// Mark as shown and update
			notification.shown = true;
			await saveScheduledNotification(notification);

			// Delete after 24 hours to keep DB clean
			setTimeout(
				async () => {
					await deleteScheduledNotification(notification.id);
				},
				24 * 60 * 60 * 1000
			);
		}
	}

	return notifications.filter((notification) => !notification.shown).length;
}

// Set up periodic check (every minute)
let checkInterval: ReturnType<typeof setInterval> | undefined;

function startNotificationChecker(): void {
	if (checkInterval) clearInterval(checkInterval);

	const tick = async () => {
		const pending = await checkScheduledNotifications();
		// The browser stops the worker anyway; don't keep it awake for nothing.
		if (pending === 0 && checkInterval) {
			clearInterval(checkInterval);
			checkInterval = undefined;
		}
	};
	checkInterval = setInterval(tick, 60 * 1000); // Check every minute

	// Check immediately
	void tick();
}

// Listen for messages from clients
let ntfyConnection: EventSource | null = null;
let currentTopic: string | null = null;
let ntfyServerUrl = 'http://localhost:8080';

sw.addEventListener('message', (event) => {
	const message = event.data as ClientMessage | undefined;

	// Clear image cache
	if (message?.type === 'CLEAR_IMAGE_CACHE') {
		event.waitUntil(
			caches.delete(IMAGE_CACHE_NAME).then(() => {
				console.log('Image cache cleared');
				event.ports[0]?.postMessage({ success: true });
			})
		);
		return;
	}

	// Schedule a notification
	if (message?.type === 'SCHEDULE_NOTIFICATION') {
		const {
			id,
			title = '',
			body = '',
			scheduledTime = Date.now(),
			data,
			icon,
			badge,
			tag,
			requireInteraction,
			vibrate
		} = message;

		const notification: ScheduledNotification = {
			id: id || `notification-${Date.now()}`,
			title,
			body,
			scheduledTime: new Date(scheduledTime).getTime(),
			data,
			icon,
			badge,
			tag,
			requireInteraction,
			vibrate,
			shown: false,
			createdAt: Date.now()
		};

		event.waitUntil(
			saveScheduledNotification(notification).then(() => {
				// A minute-checker only runs while something is pending.
				startNotificationChecker();
				console.log('Notification scheduled for:', new Date(scheduledTime));
				event.ports[0]?.postMessage({ success: true, id: notification.id });
			})
		);
	}

	// Cancel a scheduled notification
	if (message?.type === 'CANCEL_SCHEDULED_NOTIFICATION' && message.id) {
		const { id } = message;
		event.waitUntil(
			deleteScheduledNotification(id).then(() => {
				console.log('Cancelled scheduled notification:', id);
				event.ports[0]?.postMessage({ success: true });
			})
		);
	}

	// Get all scheduled notifications
	if (message?.type === 'GET_SCHEDULED_NOTIFICATIONS') {
		event.waitUntil(
			getScheduledNotifications().then((notifications) => {
				event.ports[0]?.postMessage({ success: true, notifications });
			})
		);
	}

	// NTFY subscription
	if (message?.type === 'SUBSCRIBE_NTFY' && message.topic) {
		const { topic, serverUrl } = message;

		if (ntfyConnection) {
			ntfyConnection.close();
		}

		if (serverUrl) {
			ntfyServerUrl = serverUrl;
		}

		currentTopic = topic;
		subscribeToNtfy(topic);
	}

	if (message?.type === 'UNSUBSCRIBE_NTFY') {
		if (ntfyConnection) {
			ntfyConnection.close();
			ntfyConnection = null;
			currentTopic = null;
		}
	}
});

function subscribeToNtfy(topic: string): void {
	console.log(`Connecting to ${ntfyServerUrl}/${topic}/sse`);

	const eventSource = new EventSource(`${ntfyServerUrl}/${topic}/sse`);

	eventSource.onopen = () => {
		console.log('Connected to ntfy server');
	};

	eventSource.onmessage = (event) => {
		try {
			const data = JSON.parse(event.data) as NtfyMessage;

			if (data.event === 'message') {
				console.log('Received notification:', data);

				// `timestamp` is a browser extension the service-worker lib does not declare.
				const options: NotificationOptions & { timestamp?: number } = {
					body: data.message,
					icon: '/icon-192.png',
					badge: '/icon-192.png',
					tag: data.id,
					timestamp: (data.time ?? 0) * 1000,
					data: {
						url: data.click || '/',
						actions: data.actions,
						raw: data
					}
				};
				sw.registration.showNotification(data.title || 'New Message', options);
			}
		} catch (e) {
			console.error('Error parsing notification:', e);
		}
	};

	eventSource.onerror = (error) => {
		console.error('EventSource error:', error);
		eventSource.close();

		setTimeout(() => {
			if (currentTopic) {
				console.log('Reconnecting to ntfy...');
				subscribeToNtfy(currentTopic);
			}
		}, 5000);
	};

	ntfyConnection = eventSource;
}

// Handle notification clicks
sw.addEventListener('notificationclick', (event) => {
	event.notification.close();

	const urlToOpen = (event.notification.data?.url as string | undefined) || '/';

	event.waitUntil(
		sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
			for (const client of windowClients) {
				if (client.url === urlToOpen && 'focus' in client) {
					return (client as WindowClient).focus();
				}
			}
			if (sw.clients.openWindow) {
				return sw.clients.openWindow(urlToOpen);
			}
		})
	);
});

// A new worker takes over right away instead of waiting for every tab to close.
sw.addEventListener('install', () => {
	sw.skipWaiting();
});

// Clean up old caches on activation and control open pages immediately
sw.addEventListener('activate', (event) => {
	event.waitUntil(
		sw.clients
			.claim()
			.then(() => caches.keys())
			.then((cacheNames) => {
				return Promise.all(
					cacheNames.map((cacheName) => {
						// Keep current image cache, delete old versions
						if (cacheName.startsWith('image-cache-') && cacheName !== IMAGE_CACHE_NAME) {
							return caches.delete(cacheName);
						}
					})
				);
			})
	);
});

// Start the checker only when a notification is actually pending; scheduling
// (see SCHEDULE_NOTIFICATION below) starts it on demand.
getScheduledNotifications().then((notifications) => {
	if (notifications.some((notification) => !notification.shown)) startNotificationChecker();
});
