package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

class MarketServiceTest {

	private static List<RawStock> many(int n) {
		List<RawStock> l = new ArrayList<>();
		for (int i = 0; i < n; i++) l.add(new RawStock("T" + i, "N", 10.0, 1.0, 100.0 + i, null, null, "stock", "stock", null));
		return l;
	}

	private final Clock clock = Clock.fixed(Instant.parse("2026-12-14T20:00:00Z"), ZoneOffset.UTC);

	@Test
	void hasNoDataBeforeFirstRefresh() {
		assertTrue(new MarketService(() -> many(100), clock, new LiquidityService(java.util.Map::of, e -> { })).current().isEmpty());
	}

	@Test
	void sortsByTurnoverAndStoresTimestamp() {
		MarketService s = new MarketService(() -> many(100), clock, new LiquidityService(java.util.Map::of, e -> { }));
		s.refresh();
		var snap = s.current().orElseThrow();
		assertEquals(Instant.parse("2026-12-14T20:00:00Z"), snap.updatedAt());
		assertEquals("T99", snap.assets().get(0).ticker());
	}

	@Test
	void sourceFailureKeepsPreviousSnapshot() {
		var fail = new boolean[] { false };
		MarketService s = new MarketService(() -> { if (fail[0]) throw new IllegalStateException("source down"); return many(100); }, clock, new LiquidityService(java.util.Map::of, e -> { }));
		s.refresh();
		fail[0] = true;
		s.refresh();
		assertEquals(100, s.current().orElseThrow().count());
	}

	@Test
	void tooSmallResponseDoesNotReplaceSnapshot() {
		var size = new int[] { 100 };
		MarketService s = new MarketService(() -> many(size[0]), clock, new LiquidityService(java.util.Map::of, e -> { }));
		s.refresh();
		size[0] = 3;
		s.refresh();
		assertEquals(100, s.current().orElseThrow().count());
	}

	@Test
	void marksLogosThatTheListMissedAndRevisesTheSnapshot() {
		MarketService s = new MarketService(() -> many(100), clock, new LiquidityService(java.util.Map::of, e -> { }));
		s.refresh();
		var before = s.current().orElseThrow();
		assertTrue(before.assets().stream().allMatch(Asset::hasLogo)); // sem campo de logo na origem: vale como tem logo
		s.markLogos(java.util.Set.of("T1"));
		assertTrue(s.current().orElseThrow().revision() > before.revision());
		s.markLogos(java.util.Set.of("T1")); // repetir não muda nada
		assertEquals(before.revision() + 1, s.current().orElseThrow().revision());
	}
}
