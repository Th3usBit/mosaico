package br.dev.mosaico.market;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Empresas pela Wikidata e resumos pela Wikipédia: abertos, gratuitos e sem chave.
 * A Wikidata liga cada empresa aos seus códigos na B3 (bolsa Q796297, propriedade "ticker" P249);
 * quem não está lá é procurado pelo nome oficial, com conferência de que o item é mesmo uma empresa.
 * Para os nomes que a busca não resolve, `artigos.json` diz o item certo, conferido à mão.
 * Os resumos vêm em lotes de 20 artigos por pedido, com pausa entre os pedidos, como a Wikimedia pede.
 */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "live", matchIfMissing = true)
class WikiProfileSource implements ProfileSource {

	private static final Logger log = LoggerFactory.getLogger(WikiProfileSource.class);
	static final List<String> LANGS = List.of("pt", "en", "es");
	static final int MAX_SUMMARY = 900;
	static final int BATCH = 20; // limite da Wikipédia para resumos de introdução por pedido
	private static final Duration PAUSE = Duration.ofMillis(500);
	private static final String JSON = "application/json";

	/** Tipos de item que contam como empresa (empresa, empresa de capital aberto, negócio, banco, conglomerado…). */
	static final Set<String> COMPANY = Set.of("Q4830453", "Q891723", "Q6881511", "Q783794", "Q22687", "Q1589009",
			"Q2005696", "Q219577", "Q1137109", "Q658255", "Q18388277", "Q167037", "Q43229",
			"Q1058914", "Q210167", "Q13235160", "Q161726", "Q2659904", "Q1194970");
	private static final String BRAZIL = "Q155";
	private static final String STOCK_INDEX = "Q223371"; // o índice Dow Jones também tem "bolsa" na Wikidata
	private static final String ORGANIZATION = "Q43229"; // genérico demais para empresa estrangeira: universidades, associações

	private static final String QUERY = """
			SELECT ?item ?ticker ?pt ?en ?es ?inception ?site WHERE {
			  ?item p:P414 ?listing .
			  ?listing ps:P414 wd:Q796297 ; pq:P249 ?ticker .
			  OPTIONAL { ?pt schema:about ?item ; schema:isPartOf <https://pt.wikipedia.org/> }
			  OPTIONAL { ?en schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
			  OPTIONAL { ?es schema:about ?item ; schema:isPartOf <https://es.wikipedia.org/> }
			  OPTIONAL { ?item wdt:P571 ?inception }
			  OPTIONAL { ?item wdt:P856 ?site }
			}""";

	private final WebClient web;
	private final String sparqlUrl;
	private final String apiUrl;
	private final String wikidataApi;

	WikiProfileSource(WebClient web, @Value("${mosaico.profile.sparql-url}") String sparqlUrl,
			@Value("${mosaico.profile.api-url}") String apiUrl,
			@Value("${mosaico.profile.wikidata-api-url}") String wikidataApi) {
		this.web = web;
		this.sparqlUrl = sparqlUrl;
		this.apiUrl = apiUrl;
		this.wikidataApi = wikidataApi;
	}

	@Override
	public Map<String, CompanyRef> companies() {
		String url = sparqlUrl + "?query=" + enc(QUERY);
		JsonNode body = web.json(url, "application/sparql-results+json", Duration.ofSeconds(60))
				.orElseThrow(() -> new IllegalStateException("Wikidata query failed"));
		Map<String, CompanyRef> out = new HashMap<>(parse(body));
		out.putAll(checked());
		return out;
	}

	/** As ligações conferidas à mão (`artigos.json`: código na B3 -> item da Wikidata) valem mais que qualquer busca. */
	private Map<String, CompanyRef> checked() {
		Map<String, Checked> items = checkedItems();
		Map<String, CompanyRef> out = new HashMap<>();
		List<String> ids = items.values().stream().map(Checked::item).distinct().toList();
		for (int i = 0; i < ids.size(); i += 50) { // limite da Wikidata por pedido
			JsonNode entities = entities(ids.subList(i, Math.min(ids.size(), i + 50)))
					.orElseThrow(() -> new IllegalStateException("Wikidata items failed"));
			items.forEach((ticker, c) -> {
				if (entities.has(c.item())) refOf(c.item(), entities.path(c.item())).ifPresent(ref -> {
					Map<String, String> titles = new HashMap<>(ref.titles());
					titles.keySet().removeAll(c.skip());
					out.put(ticker, new CompanyRef(ref.id(), Map.copyOf(titles), ref.founded(), ref.website()));
				});
			});
		}
		return out;
	}

	/** `skip`: idiomas em que o artigo do item é só um desvio para outra empresa (GE HealthCare leva à antiga General Electric). */
	record Checked(String item, Set<String> skip) {
	}

	static Map<String, Checked> checkedItems() {
		try (InputStream in = WikiProfileSource.class.getResourceAsStream("/artigos.json")) {
			Map<String, Checked> out = new HashMap<>();
			for (var e : JsonMapper.builder().build().readTree(in).properties()) {
				Set<String> skip = new HashSet<>();
				for (JsonNode lang : e.getValue().path("ignora")) skip.add(lang.asString(""));
				out.put(e.getKey(), new Checked(e.getValue().path("item").asString(""), Set.copyOf(skip)));
			}
			return Map.copyOf(out);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** Junta as linhas da consulta (uma por combinação de código, artigo, data e site) em uma empresa por código. */
	static Map<String, CompanyRef> parse(JsonNode body) {
		Map<String, Map<String, String>> titles = new HashMap<>();
		Map<String, Integer> founded = new HashMap<>();
		Map<String, String> sites = new HashMap<>();
		Map<String, String> itemOf = new HashMap<>();
		for (JsonNode row : body.path("results").path("bindings")) {
			String item = value(row, "item");
			String ticker = value(row, "ticker");
			if (item == null || ticker == null) continue;
			String id = item.substring(item.lastIndexOf('/') + 1);
			itemOf.putIfAbsent(ticker.trim().toUpperCase(), id);
			Map<String, String> t = titles.computeIfAbsent(id, k -> new HashMap<>());
			for (String lang : LANGS) {
				String article = value(row, lang);
				if (article != null && !t.containsKey(lang)) t.put(lang, titleOf(article));
			}
			Integer year = yearOf(value(row, "inception"));
			if (year != null) founded.merge(id, year, Math::min);
			String site = value(row, "site");
			if (site != null && site.startsWith("https://")) sites.putIfAbsent(id, site);
		}
		Map<String, CompanyRef> out = new HashMap<>();
		itemOf.forEach((ticker, id) -> out.put(ticker,
				new CompanyRef(id, Map.copyOf(titles.getOrDefault(id, Map.of())), founded.get(id), sites.get(id))));
		return out;
	}

	@Override
	public Map<String, CompanySummary> summaries(String lang, Collection<String> titles) {
		Map<String, CompanySummary> out = new HashMap<>();
		List<String> all = new ArrayList<>(titles);
		for (int i = 0; i < all.size(); i += BATCH) {
			List<String> batch = all.subList(i, Math.min(all.size(), i + BATCH));
			String url = apiUrl.replace("{lang}", lang)
					+ "?action=query&format=json&formatversion=2&redirects=1"
					+ "&prop=extracts%7Cinfo%7Cpageprops&exintro=1&explaintext=1&exlimit=" + BATCH
					+ "&inprop=url&ppprop=disambiguation&titles=" + enc(String.join("|", batch));
			Optional<JsonNode> body = web.jsonOrEmpty(url, JSON, Duration.ofSeconds(30));
			if (body.isEmpty()) {
				log.warn("Stopping the {} summaries at {} of {}: the source failed.", lang, i, all.size());
				break;
			}
			out.putAll(parseSummaries(body.get(), batch));
			if (all.size() > BATCH) WebClient.pause(PAUSE);
		}
		return out;
	}

	@Override
	public Optional<CompanyRef> findByName(String name, String lang, boolean brazil) {
		// Primeiro o nome limpo; se não achar, o nome com a forma jurídica ("okta" traz pessoas, "Okta Inc" traz a empresa).
		Optional<CompanyRef> r = search(Names.key(name), name, lang, brazil);
		String full = name.trim().replaceAll("\\s+", " ");
		if (r.isEmpty() && !Names.key(name).equalsIgnoreCase(full)) r = search(full, name, lang, brazil);
		return r;
	}

	private Optional<CompanyRef> search(String query, String name, String lang, boolean brazil) {
		if (query.length() < 2) return Optional.empty();
		Set<String> ids = new LinkedHashSet<>();
		// Estrangeira: primeiro só entre quem tem ações em bolsa. Sem isso, "Rollins" traz a faculdade e "F5", a tecla.
		if (!brazil) {
			JsonNode listed = web.json(wikidataApi + "?action=query&format=json&list=search&srlimit=10&srsearch="
					+ enc(query + " haswbstatement:P414"), JSON, Duration.ofSeconds(20)).orElse(null);
			if (listed != null) for (JsonNode s : listed.path("query").path("search")) ids.add(s.path("title").asString(""));
		}
		JsonNode found = web.json(wikidataApi + "?action=wbsearchentities&format=json&type=item&limit=" + (brazil ? 5 : 10) + "&language=" + lang
				+ "&uselang=" + lang + "&search=" + enc(query), JSON, Duration.ofSeconds(20)).orElse(null);
		if (found != null) for (JsonNode s : found.path("search")) ids.add(s.path("id").asString(""));
		ids.removeIf(String::isEmpty);
		if (ids.isEmpty()) return Optional.empty();
		return entities(ids).flatMap(entities -> pick(entities, List.copyOf(ids), name, brazil));
	}

	private Optional<JsonNode> entities(Collection<String> ids) {
		return web.json(wikidataApi + "?action=wbgetentities&format=json&props=claims%7Csitelinks%7Clabels%7Caliases"
				+ "&sitefilter=ptwiki%7Cenwiki%7Ceswiki&languages=pt%7Cen%7Ces%7Cmul&ids=" + enc(String.join("|", ids)),
				JSON, Duration.ofSeconds(20)).map(body -> body.path("entities"));
	}

	/**
	 * O primeiro resultado (na ordem da busca) cujo rótulo bate com o nome, que é empresa, que tem artigo
	 * e, se pedido, que é do Brasil. Sem isso, nada: melhor sem resumo do que o resumo de outra coisa.
	 */
	static Optional<CompanyRef> pick(JsonNode entities, List<String> ids, String name, boolean brazil) {
		if (!brazil) return pickForeign(entities, ids, name);
		// Primeiro quem tem exatamente o nome; só depois quem tem palavras a mais (filiais e marcas moram aí).
		Optional<CompanyRef> exact = pick(entities, ids, name, brazil, true);
		return exact.isPresent() ? exact : pick(entities, ids, name, brazil, false);
	}

	/**
	 * Empresa de BDR: todas têm ações em bolsa, então quem tem bolsa na Wikidata vem antes, nesta ordem:
	 * rótulo igual, apelido igual, nome com palavras a mais. Quem não tem bolsa só vale com o rótulo igual.
	 */
	private static Optional<CompanyRef> pickForeign(JsonNode entities, List<String> ids, String name) {
		List<String> listed = new ArrayList<>(), others = new ArrayList<>();
		for (String id : ids) {
			JsonNode claims = entities.path(id).path("claims");
			Set<String> kinds = ids(claims, "P31");
			if (claims.has("P576") || kinds.contains(STOCK_INDEX)) continue; // extinta, ou índice de bolsa
			if (claims.has("P414")) listed.add(id);
			else if (claims.has("P452") || kinds.stream().anyMatch(k -> COMPANY.contains(k) && !ORGANIZATION.equals(k))) others.add(id);
		}
		return first(entities, listed, e -> labels(e).anyMatch(l -> Names.exact(l, name)))
				.or(() -> first(entities, listed, e -> aliases(e).anyMatch(l -> Names.exact(l, name))))
				.or(() -> first(entities, listed, e -> Stream.concat(labels(e), aliases(e)).anyMatch(l -> longer(l, name))))
				.or(() -> first(entities, others, e -> labels(e).anyMatch(l -> Names.exact(l, name))));
	}

	/** Um nome é o outro com mais palavras. Se o oficial tem uma palavra só, não vale: "Eve" não é a "EVE Energy". */
	private static boolean longer(String label, String name) {
		String official = Names.key(name);
		return Names.same(label, name) && (official.contains(" ") || official.startsWith(Names.key(label)));
	}

	private static Optional<CompanyRef> first(JsonNode entities, List<String> ids, Predicate<JsonNode> ok) {
		return ids.stream().filter(id -> ok.test(entities.path(id))).map(id -> refOf(id, entities.path(id)))
				.flatMap(Optional::stream).findFirst();
	}

	private static Stream<String> labels(JsonNode e) {
		return StreamSupport.stream(e.path("labels").spliterator(), false).map(l -> l.path("value").asString(""));
	}

	private static Stream<String> aliases(JsonNode e) {
		return StreamSupport.stream(e.path("aliases").spliterator(), false)
				.flatMap(lang -> StreamSupport.stream(lang.spliterator(), false)).map(a -> a.path("value").asString(""));
	}

	private static Optional<CompanyRef> pick(JsonNode entities, List<String> ids, String name, boolean brazil, boolean exact) {
		for (String id : ids) {
			JsonNode e = entities.path(id);
			boolean labelOk = false;
			// Rótulo ou apelido: "TSMC" tem "Taiwan Semiconductor Manufacturing Company" entre os apelidos.
			for (JsonNode l : e.path("labels")) labelOk |= matches(l, name, exact);
			// Na busca exata, o apelido não conta: "Walmart" é apelido da Walmart Canada.
			if (!exact) for (JsonNode lang : e.path("aliases")) for (JsonNode a : lang) labelOk |= matches(a, name, false);
			if (!labelOk) continue;
			JsonNode claims = e.path("claims");
			Set<String> kinds = ids(claims, "P31");
			boolean company = kinds.stream().anyMatch(COMPANY::contains) || claims.has("P414") || claims.has("P452") || claims.has("P1128");
			if (!company) continue;
			if (brazil && !ids(claims, "P17").contains(BRAZIL)) continue;
			Optional<CompanyRef> ref = refOf(id, e);
			if (ref.isPresent()) return ref;
		}
		return Optional.empty();
	}

	/** Artigos, fundação e site do item; vazio se ele não tem artigo em nenhum dos três idiomas. */
	private static Optional<CompanyRef> refOf(String id, JsonNode e) {
		JsonNode claims = e.path("claims");
		Map<String, String> titles = new HashMap<>();
		for (String lang : LANGS) {
			String t = e.path("sitelinks").path(lang + "wiki").path("title").asString("");
			if (!t.isEmpty()) titles.put(lang, t);
		}
		if (titles.isEmpty()) return Optional.empty();
		Integer founded = null;
		for (JsonNode c : claims.path("P571")) {
			Integer y = yearOf(c.path("mainsnak").path("datavalue").path("value").path("time").asString("").replaceFirst("^\\+", ""));
			if (y != null && (founded == null || y < founded)) founded = y;
		}
		String site = null;
		for (JsonNode c : claims.path("P856")) {
			String s = c.path("mainsnak").path("datavalue").path("value").asString("");
			if (s.startsWith("https://")) { site = s; break; }
		}
		return Optional.of(new CompanyRef(id, Map.copyOf(titles), founded, site));
	}

	private static boolean matches(JsonNode label, String name, boolean exact) {
		String text = label.path("value").asString("");
		return exact ? Names.exact(text, name) : Names.same(text, name);
	}

	private static Set<String> ids(JsonNode claims, String property) {
		Set<String> out = new HashSet<>();
		for (JsonNode c : claims.path(property)) {
			String v = c.path("mainsnak").path("datavalue").path("value").path("id").asString("");
			if (!v.isEmpty()) out.add(v);
		}
		return out;
	}

	/**
	 * Lê a resposta da API da Wikipédia e liga cada resumo ao título pedido,
	 * seguindo as normalizações e redirecionamentos que a própria API informa.
	 */
	static Map<String, CompanySummary> parseSummaries(JsonNode body, Collection<String> asked) {
		JsonNode q = body.path("query");
		Map<String, String> moved = new HashMap<>();
		for (String key : List.of("normalized", "redirects")) {
			for (JsonNode n : q.path(key)) moved.put(n.path("from").asString(""), n.path("to").asString(""));
		}
		Map<String, CompanySummary> byFinal = new HashMap<>();
		for (JsonNode page : q.path("pages")) {
			if (page.path("missing").asBoolean(false) || page.path("pageprops").has("disambiguation")) continue;
			String text = shorten(WikiText.clean(page.path("extract").asString("")));
			String url = page.path("fullurl").asString("");
			if (text.isEmpty() || !url.startsWith("https://")) continue;
			byFinal.put(page.path("title").asString(""), new CompanySummary(text, url));
		}
		Map<String, CompanySummary> out = new HashMap<>();
		for (String title : asked) {
			String t = title;
			for (int hops = 0; hops < 3 && moved.containsKey(t); hops++) t = moved.get(t);
			CompanySummary s = byFinal.get(t);
			if (s != null) out.put(title, s);
		}
		return out;
	}

	/** Corta textos longos no fim da última frase que cabe. */
	static String shorten(String text) {
		if (text.length() <= MAX_SUMMARY) return text;
		int cut = text.lastIndexOf(". ", MAX_SUMMARY);
		return cut > MAX_SUMMARY / 3 ? text.substring(0, cut + 1) : text.substring(0, MAX_SUMMARY).strip() + "…";
	}

	private static String enc(String s) {
		return URLEncoder.encode(s, StandardCharsets.UTF_8);
	}

	private static String value(JsonNode row, String key) {
		JsonNode v = row.path(key).path("value");
		return v.isMissingNode() || v.isNull() ? null : v.asString(null);
	}

	/** https://pt.wikipedia.org/wiki/Banco_do_Brasil -> "Banco do Brasil". */
	static String titleOf(String articleUrl) {
		String last = articleUrl.substring(articleUrl.lastIndexOf("/wiki/") + 6);
		return URLDecoder.decode(last, StandardCharsets.UTF_8).replace('_', ' ');
	}

	/** "1953-10-03T00:00:00Z" -> 1953. Datas antes de Cristo ou malformadas ficam de fora. */
	static Integer yearOf(String date) {
		if (date == null || date.length() < 4 || date.startsWith("-")) return null;
		try {
			return Integer.parseInt(date.substring(0, 4));
		} catch (NumberFormatException e) {
			return null;
		}
	}
}
