package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** As fontes públicas do "Sobre": nomes oficiais, cadastros da B3, arquivos da CVM e a escolha na Wikidata. */
class ProfileSourcesTest {

	private final JsonMapper json = JsonMapper.builder().build();

	private JsonNode read(String s) {
		return json.readTree(s.replace('\'', '"'));
	}

	// ---- Names

	@Test
	void namesCompareWithoutAccentsCaseOrLegalForm() {
		assertEquals("itau unibanco", Names.key("ITAÚ UNIBANCO HOLDING S.A."));
		assertTrue(Names.same("VIBRA ENERGIA S.A.", "Vibra Energia"));
		assertTrue(Names.same("Vibra", "Vibra Energia"), "um é o outro com mais palavras");
		assertFalse(Names.same("Vibra", "Vibranium Corp"), "começo de palavra não basta");
		assertFalse(Names.same("SA", "S.A."), "nome curto demais não vale");
		assertTrue(Names.same("MCDONALDS CORP.", "McDonald's"), "apóstrofo não separa palavra");
		assertTrue(Names.same("MERCADOLIBRE INC", "Mercado Libre"), "sem espaços também vale");
		assertEquals(Names.key("ISHARES IBOVESPA FUNDO DE ÍNDICE"), Names.key("iShares Ibovespa Classe de Índice"));
	}

	@Test
	void namesAreShownWithoutAllCaps() {
		assertEquals("Ishares Ibovespa Fundo de Índice", Names.display("ISHARES IBOVESPA FUNDO DE ÍNDICE"));
		assertEquals("Rede D'Or São Luiz S.A.", Names.display("REDE D'OR SÃO LUIZ S.A."));
		assertEquals("BTG Pactual Logística FII", Names.display("BTG PACTUAL LOGÍSTICA FII"));
		assertEquals("XP Malls 2", Names.display("xp malls 2"));
		assertNull(Names.display(null));
	}

	// ---- B3

	@Test
	void b3ListingKeepsTheRootNameAndKind() {
		Listed petr = B3ListingSource.listedOf(read("{'issuingCompany':'petr','companyName':'PETRÓLEO BRASILEIRO S.A. PETROBRAS',"
				+ "'tradingName':'PETROBRAS','codeCVM':'9512','cnpj':'33000167000101','typeBDR':''}"), false);
		assertEquals("PETR", petr.root());
		assertEquals("9512", petr.codeCvm());
		assertFalse(petr.bdr());
		assertFalse(petr.etf());

		Listed nvdc = B3ListingSource.listedOf(read("{'issuingCompany':'NVDC','companyName':'NVIDIA CORP','codeCVM':'','cnpj':'0'}"), true);
		assertTrue(nvdc.bdr());
		assertFalse(nvdc.etf());
		assertNull(nvdc.cnpj(), "CNPJ zero não é CNPJ");

		Listed ewz = B3ListingSource.listedOf(read("{'issuingCompany':'BEWZ','companyName':'ISHARES MSCI BRAZIL ETF','codeCVM':''}"), true);
		assertTrue(ewz.etf(), "BDR de ETF estrangeiro");
		assertTrue(B3ListingSource.listedOf(read("{'issuingCompany':'BIAU','companyName':'ISHARES GOLD TRUST'}"), true).etf(),
				"trust de gestora de fundos de índice");
		assertFalse(B3ListingSource.listedOf(read("{'issuingCompany':'N1TR','companyName':'NORTHERN TRUST CORP'}"), true).etf(),
				"banco com Trust no nome continua empresa");
		assertFalse(B3ListingSource.listedOf(read("{'issuingCompany':'I1VZ','companyName':'INVESCO LTD'}"), true).etf(),
				"a gestora como empresa continua empresa");

		assertNull(B3ListingSource.listedOf(read("{'issuingCompany':'AB','companyName':'X'}"), false), "raiz com tamanho errado");
		assertNull(B3ListingSource.listedOf(read("{'issuingCompany':'ABCD','companyName':''}"), false), "sem nome");
	}

	@Test
	void b3DetailCleansTheActivityAndDropsWhatIsNotInformation() {
		CompanyDetail d = B3ListingSource.detailOf(read("{'activity':'Projeto. desenvolvimento. fabricação e venda de aeronaves',"
				+ "'industryClassification':'Bens Industriais / Material de Transporte','market':'NOVO MERCADO','website':'www.embraer.com.br'}"));
		assertEquals("Projeto, desenvolvimento, fabricação e venda de aeronaves.", d.activity());
		assertEquals("Bens Industriais / Material de Transporte", d.industry());
		assertEquals("Petróleo, Gás e Biocombustíveis / Exploração, Refino e Distribuição", B3ListingSource.detailOf(read("{'industryClassification':"
				+ "'Petróleo. Gás e Biocombustíveis / Exploração. Refino e Distribuição'}")).industry());
		assertEquals("NOVO MERCADO", d.listing());
		assertEquals("https://www.embraer.com.br", d.website());

		CompanyDetail empty = B3ListingSource.detailOf(read("{'activity':' ','industryClassification':'Não Classificados',"
				+ "'market':'BDR NÍVEL 1','website':'http://inseguro.example'}"));
		assertNull(empty.activity());
		assertNull(empty.industry());
		assertNull(empty.listing(), "segmento de BDR não é segmento de listagem");
		assertNull(empty.website(), "só https");
	}

	@Test
	void b3DetailSentAsTextWithJsonInsideIsOpened() {
		B3ListingSource b3 = new B3ListingSource(new WebClient("test"), "x", "y");
		JsonNode wrapped = json.readTree("\"{\\\"activity\\\":\\\"Transmissão de energia\\\"}\"");
		assertTrue(wrapped.isString(), "o teste começa com o JSON dentro de um texto");
		assertEquals("Transmissão de energia.", B3ListingSource.detailOf(b3.unwrap(wrapped)).activity());
		JsonNode plain = read("{'activity':'Bancos'}");
		assertSame(plain, b3.unwrap(plain));
	}

	@Test
	void b3ActivityKeepsRealSentencesAndEndsWithAPeriod() {
		assertEquals("Banco múltiplo. Seguros e previdência.", B3Text.activity("banco múltiplo. Seguros e previdência"));
		assertEquals("Varejo; e-commerce.", B3Text.activity("varejo ;e-commerce."));
	}

	@Test
	void b3RequestsGoAsBase64Json() {
		assertEquals("eyJjb2RlQ1ZNIjoiOTUxMiJ9", B3ListingSource.b64("{\"codeCVM\":\"9512\"}"));
	}

	// ---- CVM

	private static String[] h(String s) {
		return s.split(";", -1);
	}

	private static List<String[]> rows(String... lines) {
		List<String[]> out = new ArrayList<>();
		for (String l : lines) out.add(l.split(";", -1));
		return out;
	}

	@Test
	void cvmFiiFactsComeFromTheLatestMonthAndTheIsinGivesTheTicker() {
		String[] gh = h("CNPJ_Fundo_Classe;Data_Referencia;Nome_Fundo_Classe;Data_Funcionamento;Codigo_ISIN;Segmento_Atuacao;Tipo_Gestao;Nome_Administrador");
		List<String[]> geral = rows(
				"1;2026-09-01;CSHG LOGÍSTICA FII;2010-03-01;BRHGLGCTF004;Logística;Ativa;CREDIT SUISSE HEDGING-GRIFFO",
				"1;2026-10-01;PÁTRIA LOG FII;2010-03-01;BRHGLGCTF004;Logística;Ativa;PÁTRIA INVESTIMENTOS LTDA",
				"2;2026-10-01;SEM ISIN FII;2020-01-01;;Outros;Passiva;X",
				"3;2026-10-01;ISIN ESTRANHO;2020-01-01;US0378331005;Outros;Passiva;X");
		String[] ch = h("CNPJ_Fundo_Classe;Data_Referencia;Patrimonio_Liquido;Total_Numero_Cotistas");
		List<String[]> comp = rows("1;2026-09-01;1000;10", "1;2026-10-01;5123456789.12;412345");

		Map<String, FundFacts> out = CvmFundSource.fiisOf(gh, geral, ch, comp);
		assertEquals(Map.of("HGLG", out.get("HGLG")), out, "sem ISIN brasileiro, sem código");
		FundFacts f = out.get("HGLG");
		assertEquals("Pátria Log FII", f.name());
		assertEquals("Logística", f.segment());
		assertEquals("Ativa", f.management());
		assertEquals("Pátria Investimentos Ltda", f.administrator());
		assertEquals(2010, f.since());
		assertEquals(5123456789.12, f.netWorth(), 0.001);
		assertEquals(412345L, f.holders());
	}

	@Test
	void cvmEtfsAreIndexClassesInOperationWithAdministratorAndManager() {
		String[] ch = h("ID_Registro_Fundo;Tipo_Classe;Situacao;Denominacao_Social;Patrimonio_Liquido");
		List<String[]> classes = rows(
				"10;Classes de Cotas de Fundos FIIM;Em Funcionamento Normal;ISHARES IBOVESPA CLASSE DE ÍNDICE;16000000000",
				"11;Classes de Cotas de Fundos FIIM;Cancelada;ETF ANTIGO CLASSE DE ÍNDICE;1",
				"12;Classes de Cotas de Fundos FIF;Em Funcionamento Normal;FUNDO COMUM;1");
		String[] fh = h("ID_Registro_Fundo;Denominacao_Social;Administrador;Gestor");
		List<String[]> funds = rows("10;ISHARES IBOVESPA FUNDO DE ÍNDICE;BNP PARIBAS;BLACKROCK BRASIL GESTORA");

		Map<String, FundFacts> out = CvmFundSource.etfsOf(ch, classes, fh, funds);
		FundFacts f = out.get(Names.key("ISHARES IBOVESPA FUNDO DE ÍNDICE"));
		assertNotNull(f, "achado pelo nome que a B3 usa");
		assertEquals("BNP Paribas", f.administrator());
		assertEquals("Blackrock Brasil Gestora", f.manager());
		assertEquals(1.6e10, f.netWorth(), 1);
		assertNull(out.get(Names.key("ETF ANTIGO CLASSE DE ÍNDICE")), "cancelado fica fora");
		assertNull(out.get(Names.key("FUNDO COMUM")), "só fundos de índice");
	}

	@Test
	void cvmZipIsReadAsLatin1Csv() throws Exception {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
			zip.putNextEntry(new ZipEntry("inf_mensal_fii_geral_2026.csv"));
			zip.write("Nome;Segmento\nPÁTRIA;Logística\n".getBytes(StandardCharsets.ISO_8859_1));
			zip.putNextEntry(new ZipEntry("leiame.txt"));
			zip.write("ignorado".getBytes(StandardCharsets.ISO_8859_1));
		}
		List<String> seen = new ArrayList<>();
		CvmFundSource.unzip(bytes.toByteArray(), (name, rows, header) -> {
			seen.add(name);
			assertArrayEquals(new String[] {"Nome", "Segmento"}, header);
			assertArrayEquals(new String[] {"PÁTRIA", "Logística"}, rows.get(0));
		});
		assertEquals(List.of("inf_mensal_fii_geral_2026.csv"), seen);
	}

	@Test
	void cvmNumbersAndDatesRejectGarbage() {
		assertEquals(2010, CvmFundSource.year("2010-03-01"));
		assertNull(CvmFundSource.year("0001-01-01"));
		assertNull(CvmFundSource.year("abc"));
		assertEquals(12.5, CvmFundSource.number("12,5"));
		assertNull(CvmFundSource.number("0"));
		assertNull(CvmFundSource.number("-3"));
		assertNull(CvmFundSource.number("NaN"));
		assertEquals(3L, CvmFundSource.longOf("2.6"));
	}

	// ---- Wikidata

	private static String entity(String label, String p31, String country, String ptTitle, String inception, String site) {
		StringBuilder claims = new StringBuilder("{");
		if (p31 != null) claims.append("'P31':[{'mainsnak':{'datavalue':{'value':{'id':'").append(p31).append("'}}}}],");
		if (country != null) claims.append("'P17':[{'mainsnak':{'datavalue':{'value':{'id':'").append(country).append("'}}}}],");
		if (inception != null) claims.append("'P571':[{'mainsnak':{'datavalue':{'value':{'time':'+").append(inception).append("'}}}}],");
		if (site != null) claims.append("'P856':[{'mainsnak':{'datavalue':{'value':'").append(site).append("'}}}],");
		if (claims.charAt(claims.length() - 1) == ',') claims.setLength(claims.length() - 1);
		claims.append('}');
		String links = ptTitle == null ? "{}" : "{'ptwiki':{'title':'" + ptTitle + "'}}";
		return "{'labels':{'pt':{'value':'" + label + "'}},'claims':" + claims + ",'sitelinks':" + links + "}";
	}

	@Test
	void wikidataPicksTheFirstBrazilianCompanyWithTheSameNameAndAnArticle() {
		String company = "Q4830453";
		JsonNode entities = read("{"
				+ "'Q1':" + entity("Vamos", "Q5", "Q155", "Vamos (canção)", null, null) + ","          // não é empresa
				+ "'Q2':" + entity("Vamos Locação", company, "Q30", "Vamos EUA", null, null) + ","     // não é do Brasil
				+ "'Q3':" + entity("Vamos Locação", company, "Q155", null, null, null) + ","           // sem artigo
				+ "'Q4':" + entity("GTA", company, "Q155", "GTA", null, null) + ","                    // outro nome
				+ "'Q5':" + entity("Vamos Locação de Caminhões", company, "Q155", "Vamos (empresa)", "2015-00-00T00:00:00Z",
						"https://ri.grupovamos.com.br") + "}");
		CompanyRef r = WikiProfileSource.pick(entities, List.of("Q1", "Q2", "Q3", "Q4", "Q5"), "VAMOS LOCAÇÃO DE CAMINHÕES S.A.", true)
				.orElseThrow();
		assertEquals("Q5", r.id());
		assertEquals(Map.of("pt", "Vamos (empresa)"), r.titles());
		assertEquals(2015, r.founded());
		assertEquals("https://ri.grupovamos.com.br", r.website());

		assertEquals("Q2", WikiProfileSource.pick(entities, List.of("Q2"), "Vamos Locação", false).orElseThrow().id(),
				"BDR: empresa estrangeira vale");
		assertTrue(WikiProfileSource.pick(entities, List.of("Q1", "Q3", "Q4"), "Vamos", true).isEmpty(),
				"melhor sem resumo do que o resumo de outra coisa");
	}

	@Test
	void wikidataAlsoMatchesTheOfficialNameAmongTheAliases() {
		JsonNode entities = read("{'Q713418':{'labels':{'en':{'value':'TSMC'}},"
				+ "'aliases':{'en':[{'value':'Taiwan Semiconductor Manufacturing Company'},{'value':'tsmc'}]},"
				+ "'claims':{'P414':[{'mainsnak':{'datavalue':{'value':{'id':'Q13677'}}}}]},"
				+ "'sitelinks':{'enwiki':{'title':'TSMC'}}}}");
		assertEquals("Q713418", WikiProfileSource.pick(entities, List.of("Q713418"), "TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD", false)
				.orElseThrow().id());
	}

	@Test
	void wikidataPrefersTheCompanyItselfOverItsBranchesAndIgnoresCharacters() {
		JsonNode entities = read("{"
				+ "'Q2':{'labels':{'en':{'value':'Walmart Canada'}},'aliases':{'en':[{'value':'Walmart'}]},"
				+ "'claims':{'P452':[]},'sitelinks':{'enwiki':{'title':'Walmart Canada'}}},"
				+ "'Q1':{'labels':{'mul':{'value':'Walmart'}},'claims':{'P414':[]},'sitelinks':{'ptwiki':{'title':'Walmart'}}},"
				+ "'Q3':{'labels':{'en':{'value':'Snegurochka'}},'aliases':{'en':[{'value':'Snowflake'}]},"
				+ "'claims':{'P31':[{'mainsnak':{'datavalue':{'value':{'id':'Q15711870'}}}}]},'sitelinks':{'ptwiki':{'title':'Snegurochka'}}}}");
		assertEquals("Q1", WikiProfileSource.pick(entities, List.of("Q2", "Q1"), "WALMART INC.", false).orElseThrow().id(),
				"a filial vem antes na busca, mas a empresa tem o nome exato");
		assertTrue(WikiProfileSource.pick(entities, List.of("Q3"), "SNOWFLAKE INC", false).isEmpty(), "personagem não é empresa");
	}

	/** Casos reais que a primeira busca de BDRs errou: o nome começa igual, mas é outra coisa. */
	@Test
	void foreignCompaniesAreOnesListedOnAStockExchange() {
		String college = "{'labels':{'en':{'value':'Rollins College'}},'aliases':{'en':[{'value':'Rollins'}]},"
				+ "'claims':{'P1128':[],'P31':[{'mainsnak':{'datavalue':{'value':{'id':'Q43229'}}}}]},'sitelinks':{'enwiki':{'title':'Rollins College'}}}";
		String company = "{'labels':{'en':{'value':'Rollins, Inc.'}},'claims':{'P414':[]},'sitelinks':{'enwiki':{'title':'Rollins, Inc.'}}}";
		assertEquals("Q2", pickForeign("{'Q1':" + college + ",'Q2':" + company + "}", "Rollins Inc"));
		assertNull(pickForeign("{'Q1':" + college + "}", "Rollins Inc"), "melhor sem texto do que o da faculdade");

		String index = "{'labels':{'en':{'value':'Dow Jones'}},'aliases':{'en':[{'value':'Dow'}]},"
				+ "'claims':{'P414':[],'P31':[{'mainsnak':{'datavalue':{'value':{'id':'Q223371'}}}}]},'sitelinks':{'ptwiki':{'title':'Dow Jones'}}}";
		assertNull(pickForeign("{'Q1':" + index + "}", "Dow Inc"), "índice de bolsa não é empresa");

		String longer = "{'labels':{'en':{'value':'EVE Energy'}},'claims':{'P414':[]},'sitelinks':{'enwiki':{'title':'EVE Energy'}}}";
		assertNull(pickForeign("{'Q1':" + longer + "}", "Eve Holding Inc."), "uma palavra só não basta");

		String extinct = "{'labels':{'en':{'value':'Iron Mountain'}},'claims':{'P414':[],'P576':[]},'sitelinks':{'enwiki':{'title':'Iron Mountain Railway'}}}";
		assertNull(pickForeign("{'Q1':" + extinct + "}", "Iron Mountain Inc"), "empresa extinta");

		String two = "{'labels':{'en':{'value':'BP'}},'claims':{'P414':[]},'sitelinks':{'enwiki':{'title':'BP'}}}";
		assertEquals("Q1", pickForeign("{'Q1':" + two + "}", "BP Plc"), "nome de duas letras");

		String unlisted = "{'labels':{'en':{'value':'PayPal'}},'claims':{'P452':[]},'sitelinks':{'enwiki':{'title':'PayPal'}}}";
		assertEquals("Q1", pickForeign("{'Q1':" + unlisted + "}", "PayPal Holdings Inc"), "sem bolsa na Wikidata, mas com o nome igual");
	}

	private String pickForeign(String entities, String name) {
		JsonNode all = read(entities);
		return WikiProfileSource.pick(all, all.propertyNames().stream().toList(), name, false).map(CompanyRef::id).orElse(null);
	}

	@Test
	void theHandCheckedArticlesAreWellFormed() {
		Map<String, WikiProfileSource.Checked> items = WikiProfileSource.checkedItems();
		assertFalse(items.isEmpty());
		items.forEach((ticker, c) -> {
			assertTrue(ticker.matches("[A-Z0-9]{4}\\d{2}"), ticker);
			assertTrue(c.item().matches("Q\\d+"), ticker + ": " + c.item());
			assertTrue(WikiProfileSource.LANGS.containsAll(c.skip()), ticker + ": " + c.skip());
		});
	}

	@Test
	void foreignNamesLoseTheDotB3PutsInPlaceOfTheComma() {
		assertEquals("Tesla Inc", Names.display("TESLA. INC"));
		assertEquals("Amazon.com Inc", Names.display("AMAZON.COM. INC"));
		assertEquals("XP Inc.", Names.display("XP INC."));
	}

	@Test
	void aSlowB3PageIsTriedAgainBeforeGivingUp() {
		int[] calls = {0};
		WebClient flaky = new WebClient("teste") {
			@Override
			java.util.Optional<JsonNode> json(String url, String accept, java.time.Duration timeout) {
				if (++calls[0] == 1) throw new java.io.UncheckedIOException(new java.io.IOException("request timed out"));
				return java.util.Optional.of(read("{'page':{'totalPages':1},'results':[{'acronym':'ABCD','fundName':'FUNDO ABCD'}]}"));
			}
		};
		assertEquals(Map.of("ABCD", "FUNDO ABCD"), new B3ListingSource(flaky, "c/", "f/").funds("ETF"));
		assertEquals(2, calls[0]);
	}
}
