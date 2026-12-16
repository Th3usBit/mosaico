package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

class LogoServiceTest {

	private final Clock clock = Clock.fixed(Instant.parse("2026-12-15T12:00:00Z"), ZoneOffset.UTC);

	@Test
	void fetchesOncePerTickerAndReusesTheCache() {
		var calls = new AtomicInteger();
		var service = new LogoService(t -> { calls.incrementAndGet(); return Optional.of(new byte[] { 1 }); }, clock);
		service.logoOf("PETR4");
		service.logoOf("PETR4");
		assertEquals(1, calls.get());
	}

	@Test
	void remembersMissingLogosSoTheSourceIsNotHammered() {
		var calls = new AtomicInteger();
		var service = new LogoService(t -> { calls.incrementAndGet(); return Optional.empty(); }, clock);
		assertTrue(service.logoOf("NOPE11").isEmpty());
		assertTrue(service.logoOf("NOPE11").isEmpty());
		assertEquals(1, calls.get());
	}
}
