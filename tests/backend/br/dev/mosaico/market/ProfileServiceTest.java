package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

class ProfileServiceTest {

	private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-15T12:00:00Z"), ZoneOffset.UTC);
	private static final CompanyRef ITAU = new CompanyRef("Q1", Map.of("pt", "Itaú Unibanco", "en", "Itaú Unibanco"), 1924, "https://itau.com.br");
	private static final CompanyRef VALE = new CompanyRef("Q2", Map.of("pt", "Vale S.A.", "es", "Vale"), 1942, null);
	private static final CompanyRef VIBRA = new CompanyRef("Q3", Map.of("pt", "Vibra Energia"), 1971, null);
	private static final CompanyRef A = new CompanyRef("Q4", Map.of("pt", "A"), null, null);
	private static final CompanyRef B = new CompanyRef("Q5", Map.of("pt", "B"), null, null);

	private static Asset asset(String ticker, String category) {
		return new Asset(ticker, ticker, 10, 1, 100, 1000, null, category, "none", true, true, 1, null);
	}

	/** Mercado de teste: só os ativos dados, sem buscar nada. */
	private static MarketService market(Asset... assets) {
		return new MarketService(null, CLOCK, null) {
			@Override
			public Optional<Snapshot> current() {
				return Optional.of(new Snapshot(CLOCK.instant(), 1, List.of(assets)));
			}
		};
	}

	/** Wikipédia de teste: tem todos os artigos, menos "Vale" em espanhol; acha a Vibra pelo nome; conta os pedidos. */
	private static class Wiki implements ProfileSource {
		final Map<String, CompanyRef> companies;
		final AtomicInteger summaryCalls = new AtomicInteger();
		final AtomicInteger nameCalls = new AtomicInteger();
		boolean down;

		Wiki(Map<String, CompanyRef> companies) {
			this.companies = companies;
		}

		@Override
		public Map<String, CompanyRef> companies() {
			if (down) throw new IllegalStateException("down");
			return companies;
		}

		@Override
		public Map<String, CompanySummary> summaries(String lang, Collection<String> titles) {
			summaryCalls.incrementAndGet();
			Map<String, CompanySummary> out = new HashMap<>();
			if (down) return out;
			for (String t : titles) {
				if (!(lang.equals("es") && t.equals("Vale"))) out.put(t, new CompanySummary(lang + " text of " + t, "https://" + lang + ".wikipedia.org/wiki/x"));
			}
			return out;
		}

		@Override
		public Optional<CompanyRef> findByName(String name, String lang, boolean brazil) {
			nameCalls.incrementAndGet();
			if (down) throw new IllegalStateException("down");
			return brazil && Names.same(name, "Vibra Energia") ? Optional.of(VIBRA) : Optional.empty();
		}
	}

	private static class B3 implements ListingSource {
		final AtomicInteger detailCalls = new AtomicInteger();
		boolean down;

		@Override
		public Map<String, Listed> listed() {
			return Map.of(
					"VBBR", new Listed("VBBR", "24295", "VIBRA ENERGIA S.A.", "VIBRA", "1", false, false),
					"LAVV", new Listed("LAVV", "25038", "LAVVI EMPREENDIMENTOS IMOBILIÁRIOS S.A.", "LAVVI", "2", false, false),
					"BEWY", new Listed("BEWY", "50001", "ISHARES MSCI SOUTH KOREA ETF", "ISHARES MSCI", null, true, true));
		}

		@Override
		public Optional<CompanyDetail> detail(String codeCvm) {
			detailCalls.incrementAndGet();
			if (down) throw new IllegalStateException("down");
			return codeCvm.equals("25038") ? Optional.of(new CompanyDetail("Incorporação de imóveis residenciais.", "Construção Civil", "NOVO MERCADO", null))
					: Optional.empty();
		}

		@Override
		public Map<String, String> funds(String type) {
			return switch (type) {
				case "ETF" -> Map.of("BOVA", "ISHARES IBOVESPA FUNDO DE ÍNDICE");
				case "ETF-CRIPTO" -> Map.of("HASH", "HASHDEX NASDAQ CRYPTO INDEX FUNDO DE ÍNDICE", "BOVA", "REPETIDO");
				case "FII" -> Map.of("PCIP", "PÁTRIA CRÉDITO IMOBILIÁRIO FII", "TVRI", "TIVIO RENDA IMOBILIÁRIA FII");
				default -> Map.of();
			};
		}
	}

	private static class Cvm implements FundSource {
		@Override
		public Map<String, FundFacts> fiis() {
			return Map.of("HGLG", new FundFacts("Pátria Log", "Logística", null, "Ativa", "Pátria", null, 2010, 5e9, 400_000L),
					// ISIN com outra raiz: só o nome liga o fundo ao PCIP11.
					"XPTO", new FundFacts("Pátria Crédito Imobiliário FII", "Outros", null, "Ativa", "Pátria", null, 2021, 1e9, 9_000L));
		}

		@Override
		public Map<String, FundFacts> etfs() {
			return Map.of(Names.key("ISHARES IBOVESPA CLASSE DE ÍNDICE"), new FundFacts("x", null, null, null, "BNP", "Blackrock", null, 1.6e10, null));
		}
	}

	private static ProfileService service(Wiki wiki, B3 b3, Asset... assets) {
		var s = new ProfileService(wiki, b3, new Cvm(), market(assets), CLOCK);
		s.reload();
		return s;
	}

	@Test
	void answersInTheRequestedLanguageWithFoundingYearAndSite() {
		var p = service(new Wiki(Map.of("ITUB4", ITAU)), new B3(), asset("ITUB4", "stock")).profileOf("ITUB4", "en").orElseThrow();
		assertEquals("company", p.kind());
		assertEquals("wikipedia", p.source());
		assertEquals("en", p.lang());
		assertEquals("en text of Itaú Unibanco", p.summary());
		assertEquals(1924, p.facts().founded());
		assertEquals("https://itau.com.br", p.facts().website());
	}

	@Test
	void fallsBackToPortugueseWhenTheLanguageHasNoArticleOrNoText() {
		var s = service(new Wiki(Map.of("VALE3", VALE, "ITUB4", ITAU)), new B3(), asset("VALE3", "stock"), asset("ITUB4", "stock"));
		assertEquals("pt", s.profileOf("VALE3", "es").orElseThrow().lang(), "artigo em es existe, mas sem texto");
		assertEquals("pt", s.profileOf("ITUB4", "es").orElseThrow().lang(), "sem artigo em es");
	}

	@Test
	void findsTheCompanyByTheTickerRootWhenItIsUnambiguous() {
		var s = service(new Wiki(Map.of("ITUB4", ITAU, "ABCD3", A, "ABCD11", B)), new B3(),
				asset("ITUB3", "stock"), asset("ABCD4", "stock"), asset("ABCD3", "stock"));
		assertEquals("wikipedia", s.profileOf("ITUB3", "pt").orElseThrow().source());
		assertNull(s.profileOf("ABCD4", "pt").orElseThrow().summary(), "a raiz que leva a duas empresas não vale");
		assertTrue(s.profileOf("ABCD3", "pt").isPresent(), "o código exato continua valendo");
	}

	@Test
	void findsMissingCompaniesByTheirOfficialNameAndAsksOnlyOnce() {
		var wiki = new Wiki(Map.of());
		var s = service(wiki, new B3(), asset("VBBR3", "stock"));
		var p = s.profileOf("VBBR3", "pt").orElseThrow();
		assertEquals("wikipedia", p.source());
		assertEquals("pt text of Vibra Energia", p.summary());
		assertEquals("Vibra Energia S.A.", p.facts().name());
		s.profileOf("VBBR3", "pt");
		assertEquals(1, wiki.nameCalls.get());
	}

	@Test
	void withoutAnArticleTheB3ActivityIsTheSummary() {
		var b3 = new B3();
		var s = service(new Wiki(Map.of()), b3, asset("LAVV3", "stock"));
		var p = s.profileOf("LAVV3", "pt").orElseThrow();
		assertEquals("b3", p.source());
		assertNull(p.summary());
		assertEquals("Incorporação de imóveis residenciais.", p.facts().activity());
		assertEquals("NOVO MERCADO", p.facts().listing());
		var es = s.profileOf("LAVV3", "es").orElseThrow();
		assertEquals("b3", es.source());
		assertEquals("es", es.lang());
		assertEquals(Translations.of("LAVV", "es"), es.summary(), "a B3 só escreve em português: entra a nossa versão");
		assertEquals(1, b3.detailCalls.get(), "a ficha da B3 é pedida uma vez só");
	}

	@Test
	void aFailedLookupIsNotRememberedAsMissing() {
		var b3 = new B3();
		b3.down = true;
		var s = service(new Wiki(Map.of()), b3, asset("LAVV3", "stock"));
		assertNull(s.profileOf("LAVV3", "pt").orElseThrow().facts().activity());
		b3.down = false;
		assertEquals("Incorporação de imóveis residenciais.", s.profileOf("LAVV3", "pt").orElseThrow().facts().activity());
	}

	@Test
	void fiisAndEtfsComeFromTheCvmAndTheB3() {
		var s = service(new Wiki(Map.of()), new B3(), asset("HGLG11", "fii"), asset("BOVA11", "etf"), asset("BEWY39", "bdr"));
		var fii = s.profileOf("HGLG11", "pt").orElseThrow();
		assertEquals("fii", fii.kind());
		assertEquals("cvm", fii.source());
		assertEquals("Logística", fii.facts().segment());
		assertEquals(400_000L, fii.facts().holders());
		var etf = s.profileOf("BOVA11", "pt").orElseThrow();
		assertEquals("etf", etf.kind());
		assertEquals("Ishares Ibovespa Fundo de Índice", etf.facts().name());
		assertEquals("Blackrock", etf.facts().manager());
		var bdrEtf = s.profileOf("BEWY39", "pt").orElseThrow();
		assertEquals("bdr-etf", bdrEtf.kind());
		assertTrue(bdrEtf.facts().bdr());
	}

	@Test
	void etfsComeFromEveryB3ListAndKeepTheirKind() {
		var s = service(new Wiki(Map.of()), new B3(), asset("HASH11", "etf"), asset("BOVA11", "etf"));
		var hash = s.profileOf("HASH11", "pt").orElseThrow();
		assertEquals("ETF-CRIPTO", hash.facts().segment());
		assertEquals("b3", hash.source());
		assertEquals("Hashdex Nasdaq Crypto Index Fundo de Índice", hash.facts().name());
		assertEquals("ETF", s.profileOf("BOVA11", "pt").orElseThrow().facts().segment(), "a primeira lista vence");
		var fresh = service(new Wiki(Map.of()), new B3(), asset("NOVO11", "etf")).profileOf("NOVO11", "pt").orElseThrow();
		assertNull(fresh.facts().segment(), "fora das listas: sem dizer o tipo");
		assertNull(fresh.facts().name());
	}

	@Test
	void fiisMissingFromTheCvmByIsinAreFoundByNameOrShownWithTheB3Name() {
		var s = service(new Wiki(Map.of()), new B3(), asset("PCIP11", "fii"), asset("TVRI11", "fii"));
		var pcip = s.profileOf("PCIP11", "pt").orElseThrow();
		assertEquals("cvm", pcip.source());
		assertEquals(9_000L, pcip.facts().holders());
		var tvri = s.profileOf("TVRI11", "pt").orElseThrow();
		assertEquals("b3", tvri.source());
		assertEquals("Tivio Renda Imobiliária FII", tvri.facts().name());
		assertNull(tvri.facts().segment());
	}

	@Test
	void everyAssetInTheMarketHasAProfileEvenWithoutAnySource() {
		var s = service(new Wiki(Map.of()), new B3(), asset("ZZZZ3", "stock"), asset("XXXX11", "fii"));
		var stock = s.profileOf("ZZZZ3", "pt").orElseThrow();
		assertEquals("b3", stock.source());
		assertNull(stock.facts().name());
		assertNull(stock.facts().activity());
		var fii = s.profileOf("XXXX11", "pt").orElseThrow();
		assertEquals("b3", fii.source());
		assertNull(fii.facts().name());
		assertTrue(s.profileOf("NOPE3", "pt").isEmpty(), "fora do mercado");
	}

	@Test
	void textsFoundByNameAreDownloadedTogetherBeforeTheProfiles() {
		var wiki = new Wiki(Map.of());
		var vibra = asset("VBBR3", "stock");
		var s = service(wiki, new B3(), vibra, asset("LAVV3", "stock"));
		int before = wiki.summaryCalls.get();
		s.prepare(List.of(vibra, asset("LAVV3", "stock"), asset("HGLG11", "fii")));
		assertEquals(before + 1, wiki.summaryCalls.get(), "um lote, só no idioma em que há artigo");
		assertEquals("pt text of Vibra Energia", s.profileOf("VBBR3", "pt").orElseThrow().summary());
		assertEquals(before + 1, wiki.summaryCalls.get(), "o perfil não pede o texto de novo");
	}

	@Test
	void ourOwnTextIsUsedOnlyWhenThereIsNoArticleAndNoActivity() {
		var s = service(new Wiki(Map.of()), new B3(), asset("MATD3", "stock"), asset("LAVV3", "stock"));
		var p = s.profileOf("MATD3", "en").orElseThrow();
		assertEquals("site", p.source());
		assertEquals("en", p.lang());
		assertTrue(p.summary().startsWith("Hospital network"));
		assertTrue(p.url().startsWith("https://ri.materdei.com.br"));
		assertEquals("b3", s.profileOf("LAVV3", "en").orElseThrow().source());
		var withArticle = service(new Wiki(Map.of("MATD3", VALE)), new B3(), asset("MATD3", "stock"));
		assertEquals("wikipedia", withArticle.profileOf("MATD3", "pt").orElseThrow().source());
	}

	@Test
	void translationsFillOnlyTheLanguagesTheSourceDoesNotHave() {
		String root = Translations.all().entrySet().stream().filter(e -> e.getValue().keySet().equals(java.util.Set.of("es")))
				.map(Map.Entry::getKey).sorted().findFirst().orElseThrow();
		var s = service(new Wiki(Map.of(root + "3", ITAU)), new B3(), asset(root + "3", "stock"));
		var es = s.profileOf(root + "3", "es").orElseThrow();
		assertEquals(Translations.of(root, "es"), es.summary());
		assertEquals("es", es.lang());
		assertEquals("wikipedia", es.source());
		assertTrue(es.url().startsWith("https://pt.wikipedia.org"), "o link continua sendo o do artigo que existe");
		assertEquals("en text of Itaú Unibanco", s.profileOf(root + "3", "en").orElseThrow().summary());

		var inSpanish = new CompanyRef("Q9", Map.of("pt", "X", "es", "X"), null, null);
		var own = service(new Wiki(Map.of(root + "3", inSpanish)), new B3(), asset(root + "3", "stock"));
		assertEquals("es text of X", own.profileOf(root + "3", "es").orElseThrow().summary(), "o artigo no idioma vale mais");
	}

	@Test
	void everyTranslationIsASentenceInAKnownLanguage() {
		assertTrue(Translations.all().size() > 500);
		Translations.all().forEach((root, texts) -> {
			assertEquals(4, root.length(), root);
			assertFalse(texts.isEmpty(), root);
			texts.forEach((lang, text) -> {
				assertTrue(ProfileService.LANGS.contains(lang), root + " " + lang);
				assertTrue(text.length() >= 25 && text.length() <= 260 && text.endsWith("."), root + " " + lang + ": " + text);
			});
		});
	}

	@Test
	void everyOwnTextIsCompleteInTheThreeLanguages() {
		assertFalse(OwnTexts.all().isEmpty());
		OwnTexts.all().forEach((root, texts) -> {
			assertEquals(4, root.length(), root);
			for (String lang : ProfileService.LANGS) {
				assertTrue(texts.get(lang).text().length() > 60 && texts.get(lang).text().endsWith("."), root + " " + lang);
				assertTrue(texts.get(lang).url().startsWith("https://"), root);
			}
		});
	}

	@Test
	void afterManyFailuresInARowItStopsAskingB3ButRemembersWhoWasLeftWithoutASheet() {
		var b3 = new B3();
		var s = service(new Wiki(Map.of()), b3, asset("LAVV3", "stock"), asset("ZZZZ3", "stock"));
		b3.down = true;
		for (int i = 0; i < 20; i++) s.profileOf("LAVV3", "pt");
		assertEquals(ProfileService.MAX_FAILURES, b3.detailCalls.get(), "B3 fora do ar não prende a carga");
		assertTrue(s.lookupFailed("LAVV3"));
		assertFalse(s.lookupFailed("ZZZZ3"), "fora da lista da B3 não é falha");
		b3.down = false;
		s.reload();
		assertEquals("Incorporação de imóveis residenciais.", s.profileOf("LAVV3", "pt").orElseThrow().facts().activity());
		assertFalse(s.lookupFailed("LAVV3"));
	}

	@Test
	void downloadsSummariesInOneBatchPerLanguageAndAnswersFromMemory() {
		var wiki = new Wiki(Map.of("ITUB4", ITAU, "VALE3", VALE));
		var s = service(wiki, new B3(), asset("ITUB4", "stock"));
		assertEquals(3, wiki.summaryCalls.get(), "um lote por idioma");
		for (int i = 0; i < 5; i++) s.profileOf("ITUB4", "pt");
		assertEquals(3, wiki.summaryCalls.get(), "a resposta não pede nada à origem");
	}

	@Test
	void keepsThePreviousDataWhenTheSourceFails() {
		var wiki = new Wiki(Map.of("ITUB4", ITAU));
		var s = service(wiki, new B3(), asset("ITUB4", "stock"));
		wiki.down = true;
		s.reload();
		assertEquals("pt text of Itaú Unibanco", s.profileOf("ITUB4", "pt").orElseThrow().summary());
	}

	@Test
	void keepsOldSummariesWhenOnlyTheTextDownloadFails() {
		var wiki = new Wiki(Map.of("ITUB4", ITAU)) {
			int round;

			@Override
			public Map<String, CompanySummary> summaries(String lang, Collection<String> titles) {
				// Primeira carga (3 idiomas) funciona; na segunda, a lista vem mas os textos não.
				return round++ < 3 ? super.summaries(lang, titles) : Map.of();
			}
		};
		var s = service(wiki, new B3(), asset("ITUB4", "stock"));
		s.reload();
		assertEquals("pt text of Itaú Unibanco", s.profileOf("ITUB4", "pt").orElseThrow().summary());
	}
}
