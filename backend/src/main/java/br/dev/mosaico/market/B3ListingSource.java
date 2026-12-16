package br.dev.mosaico.market;

import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * Cadastros públicos da B3, os mesmos que alimentam as páginas "Empresas listadas" e "Fundos listados" do site da B3.
 * O pedido vai em JSON codificado em base64 no próprio endereço; as listas vêm em páginas de até 120 itens.
 */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "live", matchIfMissing = true)
class B3ListingSource implements ListingSource {

	private static final Logger log = LoggerFactory.getLogger(B3ListingSource.class);
	static final int PAGE = 120;
	private static final Duration PAUSE = Duration.ofMillis(300);
	private static final int TRIES = 3;
	private static final String JSON = "application/json";

	private final WebClient web;
	private final String companiesUrl;
	private final String fundsUrl;

	B3ListingSource(WebClient web, @Value("${mosaico.b3.companies-url}") String companiesUrl,
			@Value("${mosaico.b3.funds-url}") String fundsUrl) {
		this.web = web;
		this.companiesUrl = companiesUrl;
		this.fundsUrl = fundsUrl;
	}

	@Override
	public Map<String, Listed> listed() {
		Map<String, Listed> out = new HashMap<>();
		pages(companiesUrl + "GetInitialCompanies/", "{\"language\":\"pt-br\",\"pageNumber\":%d,\"pageSize\":%d}",
				r -> put(out, listedOf(r, false)));
		// BDRs (patrocinados ou não) vêm de outra lista; a de empresas não traz os não patrocinados.
		pages(companiesUrl + "GetCompaniesBDR/", "{\"language\":\"pt-br\",\"pageNumber\":%d,\"pageSize\":%d}",
				r -> put(out, listedOf(r, true)));
		log.info("B3 listings loaded: {} issuers.", out.size());
		return out;
	}

	private static void put(Map<String, Listed> out, Listed l) {
		if (l == null) return;
		// A lista de BDRs é a mais completa para estrangeiros: ela vence a de empresas.
		if (l.bdr() || !out.containsKey(l.root())) out.put(l.root(), l);
	}

	static Listed listedOf(JsonNode r, boolean bdrList) {
		String root = r.path("issuingCompany").asString("").trim().toUpperCase();
		String name = r.path("companyName").asString("").trim();
		if (root.length() != 4 || name.isEmpty()) return null;
		String typeBdr = r.path("typeBDR").asString("");
		boolean bdr = bdrList || !typeBdr.isBlank();
		String category = r.path("describleCategoryBVMF").asString("");
		// BDR de fundo estrangeiro (ETF ou ETP): a categoria ou o próprio nome dizem.
		// Também os "trusts" das gestoras de fundos de índice (ISHARES GOLD TRUST, SPDR...).
		boolean etf = bdr && (category.toUpperCase().matches(".*\\bET[FP]\\b.*") || name.toUpperCase().matches(".*\\bET[FP]S?\\b.*")
				|| name.toUpperCase().matches("^(ISHARES|SPDR|INVESCO|VANGUARD|GLOBAL X|PROSHARES|GRAYSCALE|WISDOMTREE|VANECK)\\b.*\\b(TRUST|FUNDS?)\\b.*"));
		String cnpj = r.path("cnpj").asString("").replaceAll("\\D", "");
		return new Listed(root, r.path("codeCVM").asString(""), name, r.path("tradingName").asString("").trim(),
				cnpj.isEmpty() || cnpj.equals("0") ? null : cnpj, bdr, etf);
	}

	@Override
	public Optional<CompanyDetail> detail(String codeCvm) {
		if (codeCvm == null || codeCvm.isBlank()) return Optional.empty();
		return web.json(companiesUrl + "GetDetail/" + b64("{\"codeCVM\":\"" + codeCvm.replaceAll("\\D", "") + "\",\"language\":\"pt-br\"}"),
				JSON, Duration.ofSeconds(20)).map(this::unwrap).map(B3ListingSource::detailOf);
	}

	/** A ficha às vezes vem como texto com o JSON dentro (codificada duas vezes): abre o texto. */
	JsonNode unwrap(JsonNode node) {
		return node != null && node.isString() ? web.parse(node.asString()) : node;
	}

	static CompanyDetail detailOf(JsonNode d) {
		String activity = blankToNull(d.path("activity").asString(""));
		if (activity != null) activity = cleanActivity(activity);
		String industry = blankToNull(d.path("industryClassification").asString(""));
		if (industry != null && industry.startsWith("Não Classificad")) industry = null;
		String listing = blankToNull(d.path("market").asString(""));
		if (listing != null && listing.contains("BDR")) listing = null;
		String site = blankToNull(d.path("website").asString(""));
		if (site != null && !site.startsWith("http")) site = "https://" + site.replaceFirst("^/+", "");
		if (site != null && !site.startsWith("https://")) site = null;
		return new CompanyDetail(activity, industry, listing, site);
	}

	/**
	 * A B3 troca as vírgulas da atividade por pontos ("Projeto. desenvolvimento. fabricação"):
	 * ponto seguido de palavra minúscula volta a ser vírgula, e o texto termina com ponto.
	 */
	static String cleanActivity(String s) {
		String t = s.strip().replaceAll("\\s+", " ").replaceAll("\\.\\s+(?=\\p{javaLowerCase})", ", ");
		t = t.replaceAll("\\s*;\\s*", "; ");
		if (!t.isEmpty()) t = Character.toUpperCase(t.charAt(0)) + t.substring(1);
		return t.endsWith(".") ? t : t + ".";
	}

	@Override
	public Map<String, String> funds(String type) {
		Map<String, String> out = new HashMap<>();
		pages(fundsUrl + "GetListFunds/",
				"{\"language\":\"pt-br\",\"typeFund\":\"" + type + "\",\"pageNumber\":%d,\"pageSize\":%d,\"keyword\":\"\"}",
				r -> {
					String root = r.path("acronym").asString("").trim().toUpperCase();
					String name = r.path("fundName").asString("").trim();
					if (root.length() == 4 && !name.isEmpty()) out.putIfAbsent(root, name);
				});
		log.info("B3 {} funds loaded: {}.", type, out.size());
		return out;
	}

	/** Percorre todas as páginas de uma lista, com pausa entre os pedidos. */
	private void pages(String base, String bodyTemplate, java.util.function.Consumer<JsonNode> each) {
		int total = 1;
		for (int page = 1; page <= total && page <= 100; page++) {
			JsonNode body = listPage(base + b64(String.format(bodyTemplate, page, PAGE)))
					.orElseThrow(() -> new IllegalStateException("B3 list not found: " + base));
			Integer pages = body.path("page").path("totalPages").isNumber() ? body.path("page").path("totalPages").asInt() : null;
			total = pages == null ? page : pages;
			for (JsonNode r : body.path("results")) each.accept(r);
			if (page < total) WebClient.pause(PAUSE);
		}
	}

	/** O site da B3 tem horas lentas: uma página que não responde ganha mais duas chances antes de a carga desistir. */
	private Optional<JsonNode> listPage(String url) {
		for (int attempt = 1; ; attempt++) {
			try {
				return web.json(url, JSON, Duration.ofSeconds(60));
			} catch (UncheckedIOException e) {
				if (attempt == TRIES) throw e;
				log.info("B3 list attempt {} failed, trying again: {}", attempt, e.getMessage());
				WebClient.pause(PAUSE.multipliedBy(10L * attempt));
			}
		}
	}

	static String b64(String json) {
		return Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
	}

	private static String blankToNull(String s) {
		return s == null || s.isBlank() ? null : s.strip();
	}
}
