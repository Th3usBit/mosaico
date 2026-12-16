package br.dev.mosaico.market;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

/** Guarda os logos em memória: um pedido à origem por ativo, e as ausências por uma hora. */
@Service
public class LogoService {

	private static final Duration MISS_TTL = Duration.ofHours(1);
	private static final int MAX_MISSES = 5_000; // evita encher a memória com tickers inventados

	private record Entry(Optional<byte[]> logo, Instant at) {
	}

	private final ConcurrentHashMap<String, Entry> cache = new ConcurrentHashMap<>();
	private final LogoSource source;
	private final Clock clock;

	public LogoService(LogoSource source, Clock clock) {
		this.source = source;
		this.clock = clock;
	}

	public Optional<byte[]> logoOf(String ticker) {
		Entry cached = cache.get(ticker);
		if (cached != null && (cached.logo().isPresent() || cached.at().plus(MISS_TTL).isAfter(clock.instant()))) {
			return cached.logo();
		}
		Optional<byte[]> fetched = source.fetch(ticker);
		if (fetched.isPresent() || cache.size() < MAX_MISSES) {
			cache.put(ticker, new Entry(fetched, clock.instant()));
		}
		return fetched;
	}
}
