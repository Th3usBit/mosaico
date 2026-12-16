package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Map;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class WikiProfileSourceTest {

	private final JsonMapper json = JsonMapper.builder().build();

	private static String row(String item, String ticker, String pt, String inception, String site) {
		StringBuilder b = new StringBuilder("{\"item\":{\"value\":\"http://www.wikidata.org/entity/" + item + "\"},\"ticker\":{\"value\":\"" + ticker + "\"}");
		if (pt != null) b.append(",\"pt\":{\"value\":\"").append(pt).append("\"}");
		if (inception != null) b.append(",\"inception\":{\"value\":\"").append(inception).append("\"}");
		if (site != null) b.append(",\"site\":{\"value\":\"").append(site).append("\"}");
		return b.append('}').toString();
	}

	@Test
	void groupsTheQueryRowsIntoOneCompanyPerTicker() {
		String body = "{\"results\":{\"bindings\":["
				+ row("Q210047", "PETR4", "https://pt.wikipedia.org/wiki/Petrobras", "1953-10-03T00:00:00Z", "https://petrobras.com.br") + ","
				+ row("Q210047", "PETR3", null, "1954-01-01T00:00:00Z", "http://inseguro.example") + ","
				+ row("Q610817", "bbas3", "https://pt.wikipedia.org/wiki/Banco_do_Brasil", "-0500-01-01T00:00:00Z", null)
				+ "]}}";
		Map<String, CompanyRef> out = WikiProfileSource.parse(json.readTree(body));
		assertEquals(3, out.size());
		CompanyRef petr = out.get("PETR3");
		assertEquals("Q210047", petr.id());
		assertEquals("Petrobras", petr.titles().get("pt"));
		assertEquals(1953, petr.founded(), "fica o ano mais antigo");
		assertEquals("https://petrobras.com.br", petr.website(), "só site https");
		CompanyRef bb = out.get("BBAS3");
		assertEquals("Banco do Brasil", bb.titles().get("pt"));
		assertNull(bb.founded());
		assertNull(bb.website());
	}

	@Test
	void readsABatchFollowingRedirectsAndSkippingMissingAndDisambiguationPages() {
		String body = """
				{"query":{
				  "normalized":[{"from":"vale S.A.","to":"Vale S.A."}],
				  "redirects":[{"from":"Banco Bradesco","to":"Bradesco"}],
				  "pages":[
				    {"title":"Bradesco","extract":" Banco brasileiro. ","fullurl":"https://pt.wikipedia.org/wiki/Bradesco"},
				    {"title":"Vale S.A.","extract":"Mineradora.","fullurl":"https://pt.wikipedia.org/wiki/Vale_S.A."},
				    {"title":"Itaú","extract":"x","fullurl":"https://pt.wikipedia.org/wiki/Ita%C3%BA","pageprops":{"disambiguation":""}},
				    {"title":"Inexistente","missing":true},
				    {"title":"Golpe","extract":"x","fullurl":"javascript:alert(1)"}
				  ]}}""";
		Map<String, CompanySummary> out = WikiProfileSource.parseSummaries(json.readTree(body),
				java.util.List.of("Banco Bradesco", "vale S.A.", "Itaú", "Inexistente", "Golpe"));
		assertEquals(2, out.size());
		assertEquals("Banco brasileiro.", out.get("Banco Bradesco").text());
		assertEquals("https://pt.wikipedia.org/wiki/Bradesco", out.get("Banco Bradesco").url());
		assertEquals("Mineradora.", out.get("vale S.A.").text());
	}

	@Test
	void shortensLongTextsAtTheEndOfASentence() {
		String sentence = "Frase com algumas palavras. ";
		String longText = sentence.repeat(60).strip();
		String cut = WikiProfileSource.shorten(longText);
		assertTrue(cut.length() <= WikiProfileSource.MAX_SUMMARY);
		assertTrue(cut.endsWith("palavras."));
		assertEquals("Curto.", WikiProfileSource.shorten("Curto."));
	}

	@Test
	void decodesArticleTitlesAndYears() {
		assertEquals("Itaú Unibanco", WikiProfileSource.titleOf("https://pt.wikipedia.org/wiki/Ita%C3%BA_Unibanco"));
		assertEquals(1953, WikiProfileSource.yearOf("1953-10-03T00:00:00Z"));
		assertNull(WikiProfileSource.yearOf("x"));
		assertNull(WikiProfileSource.yearOf(null));
	}
}
