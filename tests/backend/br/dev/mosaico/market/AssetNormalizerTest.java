package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class AssetNormalizerTest {

	private static RawStock raw(String t, Double close, Double change, Double vol, Double cap, String sector, String type, String sub) {
		return new RawStock(t, "Nome " + t, close, change, vol, cap, sector, type, sub, null);
	}

	@Test
	void normalizesAStock() {
		Asset a = AssetNormalizer.normalize(raw("petr4", 39.55, -0.6, 1000.0, 5.0, "Energy Minerals", "stock", "stock")).orElseThrow();
		assertEquals("PETR4", a.ticker());
		assertEquals("stock", a.category());
		assertEquals("energy-minerals", a.sector());
		assertEquals(39550.0, a.turnover(), 1e-6);
	}

	@Test
	void dropsItemsWithoutPriceOrChange() {
		assertTrue(AssetNormalizer.normalize(raw("X1", null, 0.0, 1.0, null, null, "stock", "stock")).isEmpty());
		assertTrue(AssetNormalizer.normalize(raw("X1", 1.0, null, 1.0, null, null, "stock", "stock")).isEmpty());
		assertTrue(AssetNormalizer.normalize(raw(" ", 1.0, 0.0, 1.0, null, null, "stock", "stock")).isEmpty());
		assertTrue(AssetNormalizer.normalize(null).isEmpty());
	}

	@Test
	void neverProducesNaNOrInfinity() {
		Asset a = AssetNormalizer.normalize(raw("Z", 2.0, 1.0, Double.NaN, Double.POSITIVE_INFINITY, null, "fund", "fii")).orElseThrow();
		assertEquals(0, a.volume());
		assertEquals(0.0, a.turnover());
		assertNull(a.marketCap());
		assertEquals("fii", a.category());
		assertEquals("none", a.sector());
	}

	@Test
	void classifiesAssetTypes() {
		assertEquals("bdr", AssetNormalizer.categoryOf(raw("a", 1.0, 0.0, 0.0, null, null, "bdr", "bdr")));
		assertEquals("etf", AssetNormalizer.categoryOf(raw("a", 1.0, 0.0, 0.0, null, null, "fund", "etf")));
		assertEquals("other", AssetNormalizer.categoryOf(raw("a", 1.0, 0.0, 0.0, null, null, "fund", null)));
	}

	@Test
	void removesBrokenCharacterFromName() {
		RawStock r = new RawStock("A", "CLASSE DE \uFFFDNDICE", 1.0, 0.0, 1.0, null, null, "fund", "etf", null);
		assertFalse(AssetNormalizer.normalize(r).orElseThrow().name().contains("\uFFFD"));
	}

	@Test
	void dropsTypesTheProductDoesNotShow() {
		for (String sub : new String[] {"unit", "fi-agro", "fi-infra"}) {
			assertTrue(AssetNormalizer.normalize(raw("XXXX11", 10.0, 1.0, 100.0, null, null, "fund", sub)).isEmpty(), sub);
		}
		assertTrue(AssetNormalizer.normalize(raw("XXXX11", 10.0, 1.0, 100.0, null, null, "fund", null)).isEmpty());
		assertTrue(AssetNormalizer.normalize(raw("PETR4", 10.0, 1.0, 100.0, null, null, "stock", null)).isPresent());
	}

	@Test
	void flagsAssetsWhoseOnlyLogoIsTheGenericPlaceholder() {
		assertTrue(AssetNormalizer.hasRealLogo("https://icons.brapi.dev/icons/PETR4.svg"));
		assertFalse(AssetNormalizer.hasRealLogo("https://icons.brapi.dev/icons/BRAPI.svg"));
		assertTrue(AssetNormalizer.hasRealLogo(null));
	}

	@Test
	void dropsTheFractionalMarketSoNoShareCountsTwice() {
		for (String t : new String[] {"PETR4F", "TAEE11F", "MRSA5BF", "b3sa3f"}) {
			assertTrue(AssetNormalizer.normalize(raw(t, 10.0, 1.0, 1.0, null, null, "stock", "stock")).isEmpty(), t);
		}
		for (String t : new String[] {"PETR4", "TAEE11", "BOVA11", "A1MD34", "CASF3"}) {
			assertTrue(AssetNormalizer.normalize(raw(t, 10.0, 1.0, 1.0, null, null, "stock", "stock")).isPresent(), t);
		}
	}

	@Test
	void dropsTheReferenceValueOfEtfsWhichNobodyTrades() {
		assertTrue(AssetNormalizer.normalize(raw("BOVA", 160.8, 1.0, 0.0, null, null, "fund", "etf")).isEmpty());
		assertTrue(AssetNormalizer.normalize(raw("BOVA11", 160.8, 1.0, 10.0, null, null, "fund", "etf")).isPresent());
	}
}
