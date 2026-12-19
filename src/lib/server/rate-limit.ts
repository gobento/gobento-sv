export class TokenBucket<_Key> {
	public max: number;
	public refillIntervalSeconds: number;

	constructor(max: number, refillIntervalSeconds: number) {
		this.max = max;
		this.refillIntervalSeconds = refillIntervalSeconds;
	}

	private storage = new Map<_Key, Bucket>();

	/** Above this many tracked keys, fully refilled buckets are dropped. */
	private static readonly MAX_BUCKETS = 10_000;

	private prune(now: number) {
		if (this.storage.size < TokenBucket.MAX_BUCKETS) return;
		const refillMs = this.refillIntervalSeconds * 1000;
		for (const [key, bucket] of this.storage) {
			const refills = Math.floor((now - bucket.refilledAt) / refillMs);
			if (bucket.count + refills >= this.max) this.storage.delete(key);
		}
	}

	public check(key: _Key, cost: number): boolean {
		if (cost > this.max) return false;
		const bucket = this.storage.get(key) ?? null;
		if (bucket === null) {
			return true;
		}
		const now = Date.now();
		const refill = Math.floor((now - bucket.refilledAt) / (this.refillIntervalSeconds * 1000));
		if (refill > 0) {
			return Math.min(bucket.count + refill, this.max) >= cost;
		}
		return bucket.count >= cost;
	}

	public consume(key: _Key, cost: number): boolean {
		if (cost > this.max) return false;
		let bucket = this.storage.get(key) ?? null;
		const now = Date.now();
		if (bucket === null) {
			this.prune(now);
			bucket = {
				count: this.max - cost,
				refilledAt: now
			};
			this.storage.set(key, bucket);
			return true;
		}
		const refill = Math.floor((now - bucket.refilledAt) / (this.refillIntervalSeconds * 1000));
		if (refill > 0) {
			bucket.count = Math.min(bucket.count + refill, this.max);
			bucket.refilledAt = now;
		}
		if (bucket.count < cost) {
			this.storage.set(key, bucket);
			return false;
		}
		bucket.count -= cost;
		this.storage.set(key, bucket);
		return true;
	}
}
interface Bucket {
	count: number;
	refilledAt: number;
}
