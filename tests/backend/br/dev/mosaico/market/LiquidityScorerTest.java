package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.io.BufferedReader;
import java.io.StringReader;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class LiquidityScorerTest {

	private static Asset asset(String t, String cat, double turnover) {
		return new Asset(t, t, 10, 0, 1, turnover, null, cat, "none", true, false, 0, null);
	}

	private static Map<LocalDate, Map<String, TradingDay>> history(int sessions, Map<String, TradingDay> typical) {
		Map<LocalDate, Map<String, TradingDay>> h = new HashMap<>();
		for (int i = 0; i < sessions; i++) h.put(LocalDate.of(2026, 11, 1).plusDays(i), new HashMap<>(typical));
		return h;
	}

	@Test
	void ranksByNegotiabilityIndexAndKeepsUntilNinetyNinePercent() {
		var h = history(21, Map.of(
				"AAAA3", new TradingDay(50_000, 9_000_000_000.0),
				"BBBB3", new TradingDay(5_000, 900_000_000.0),
				"CCCC3", new TradingDay(10, 1_000.0)));
		var scores = LiquidityScorer.scores(h);
		assertTrue(scores.get("AAAA3").index() > scores.get("BBBB3").index());
		assertTrue(scores.get("BBBB3").index() > scores.get("CCCC3").index());
		var out = LiquidityScorer.apply(List.of(asset("CCCC3", "stock", 1), asset("BBBB3", "stock", 1), asset("AAAA3", "stock", 1)), scores);
		var liquid = out.stream().filter(Asset::liquid).toList();
		assertEquals(List.of("AAAA3", "BBBB3"), liquid.stream().sorted(java.util.Comparator.comparingInt(Asset::rank)).map(Asset::ticker).toList());
		assertEquals(1, out.stream().filter(a -> a.ticker().equals("AAAA3")).findFirst().orElseThrow().rank());
		assertFalse(out.stream().filter(a -> a.ticker().equals("CCCC3")).findFirst().orElseThrow().liquid());
	}

	@Test
	void requiresPresenceInNinetyFivePercentOfTheSessions() {
		Map<LocalDate, Map<String, TradingDay>> h = history(20, Map.of("AAAA3", new TradingDay(1000, 1e9), "BBBB3", new TradingDay(1000, 1e9)));
		// BBBB3 some em 3 dos 20 pregões: presença de 85%.
		int i = 0;
		for (var day : h.values()) if (i++ < 3) day.remove("BBBB3");
		var out = LiquidityScorer.apply(List.of(asset("AAAA3", "stock", 1), asset("BBBB3", "stock", 1)), LiquidityScorer.scores(h));
		assertTrue(out.get(0).liquid());
		assertFalse(out.get(1).liquid());
	}

	@Test
	void ranksEachTypeOnItsOwn() {
		var h = history(21, Map.of("AAAA3", new TradingDay(1000, 1e9), "FFFF11", new TradingDay(1000, 1e9)));
		var out = LiquidityScorer.apply(List.of(asset("AAAA3", "stock", 1), asset("FFFF11", "fii", 1)), LiquidityScorer.scores(h));
		assertEquals(1, out.get(0).rank());
		assertEquals(1, out.get(1).rank());
	}

	@Test
	void withoutHistoryItFallsBackToTodaysTurnover() {
		var out = LiquidityScorer.apply(List.of(
				asset("AAAA3", "stock", 8e9), asset("BBBB3", "stock", 1.5e9), asset("CCCC3", "stock", 4e8),
				asset("DDDD3", "stock", 5e6), asset("EEEE3", "stock", 2e6), asset("FFFF3", "stock", 5e5)), Map.of());
		assertEquals(List.of("AAAA3", "BBBB3", "CCCC3"), out.stream().filter(Asset::liquid).map(Asset::ticker).toList());
	}

	@Test
	void anAssetMissingFromTheHistoryIsNotLiquid() {
		var h = history(21, Map.of("AAAA3", new TradingDay(1000, 1e9)));
		var out = LiquidityScorer.apply(List.of(asset("AAAA3", "stock", 1), asset("NEWW3", "stock", 9e9)), LiquidityScorer.scores(h));
		assertTrue(out.get(0).liquid());
		assertFalse(out.get(1).liquid());
	}

	@Test
	void indexIsNeverNaNEvenWithEmptyDays() {
		Map<LocalDate, Map<String, TradingDay>> h = new HashMap<>();
		h.put(LocalDate.of(2026, 11, 2), Map.of());
		h.put(LocalDate.of(2026, 11, 3), Map.of("AAAA3", new TradingDay(0, 0)));
		for (var s : LiquidityScorer.scores(h).values()) assertFalse(Double.isNaN(s.index()));
	}

	@Test
	void parsesTheCotahistLayout() throws Exception {
		String petr = line("PETR4", "02", "010", 35683, 201312661000L);
		String frac = line("PETR4F", "96", "010", 5, 100000L);
		String other = line("PETR4", "02", "070", 9, 900000L);
		var parsed = CotahistSource.parse(new BufferedReader(new StringReader(String.join("\n", "00COTAHIST.2026BOVESPA 20261214", petr, frac, other))));
		assertEquals(1, parsed.size());
		assertEquals(35683, parsed.get("PETR4").trades());
		assertEquals(2013126610.0, parsed.get("PETR4").volume(), 0.001);
	}

	/** Monta uma linha de cotação com os campos nas posições do layout COTAHIST (245 colunas). */
	private static String line(String ticker, String bdi, String market, long trades, long volumeCents) {
		StringBuilder b = new StringBuilder(" ".repeat(245));
		b.replace(0, 2, "01");
		b.replace(2, 10, "20261214");
		b.replace(10, 12, bdi);
		b.replace(12, 12 + ticker.length(), ticker);
		b.replace(24, 27, market);
		b.replace(147, 152, String.format("%05d", trades));
		b.replace(170, 188, String.format("%018d", volumeCents));
		return b.toString();
	}
}
