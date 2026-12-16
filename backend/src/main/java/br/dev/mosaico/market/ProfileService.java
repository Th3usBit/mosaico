package br.dev.mosaico.market;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * "Sobre" de cada ativo, de fontes públicas:
 * <ul>
 * <li>ações: resumo da Wikipédia (pelo código na Wikidata ou pelo nome oficial) e a ficha da B3 (atividade, setor, listagem);
 * sem artigo, a atividade da B3 é o resumo;</li>
 * <li>BDRs: resumo da Wikipédia da empresa estrangeira, achada pelo nome oficial na lista de BDRs da B3;</li>
 * <li>FIIs: informe mensal da CVM; ETFs: lista da B3 e cadastro da CVM (a interface escreve o texto nos três idiomas).</li>
 * </ul>
 * Listas e resumos em lote são baixados uma vez por dia; o que depende de um ativo só (ficha da B3, busca por nome)
 * é pedido na primeira vez que alguém abre o ativo e fica guardado. Falha da origem nunca apaga o que já se tinha.
 */
@Service
public class ProfileService {

	private static final Logger log = LoggerFactory.getLogger(ProfileService.class);
	static final List<String> LANGS = List.of("pt", "en", "es");
	static final List<String> FALLBACK = List.of("pt", "en", "es");
	private static final Duration MISS_TTL = Duration.ofHours(6);
	private static final int MAX_LAZY = 5_000;
	/** Depois de tantos pedidos seguidos sem resposta, a fonte está fora do ar: a carga para de esperar por ela. */
	static final int MAX_FAILURES = 5;

	/** Listas de ETFs da B3: ações, renda fixa, criptoativos e fundos imobiliários. */
	static final List<String> ETF_LISTS = List.of("ETF", "ETF-RF", "ETF-CRIPTO", "ETF-FII");
	static final String B3_FUNDS_URL = "https://www.b3.com.br/pt_br/produtos-e-servicos/negociacao/renda-variavel/fundos-de-investimentos/";
	static final String B3_URL = "https://www.b3.com.br/pt_br/produtos-e-servicos/negociacao/renda-variavel/empresas-listadas.htm";
	static final String CVM_FII_URL = "https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal";
	static final String CVM_FUNDS_URL = "https://dados.cvm.gov.br/dataset/fi-cad";

	/**
	 * O que a interface mostra. `kind`: company, bdr, bdr-etf, fii ou etf. `source`: wikipedia, b3, cvm ou site (o da empresa).
	 * `lang` e `summary` só existem quando há texto da Wikipédia ou nosso; `url` é o link da fonte.
	 */
	public record Profile(String ticker, String kind, String source, String lang, String summary, String url, Facts facts) {
	}

	private record Lazy<T>(Optional<T> value, Instant at) {
	}

	private final ProfileSource wiki;
	private final ListingSource listing;
	private final FundSource funds;
	private final MarketService market;
	private final Clock clock;

	private volatile Map<String, CompanyRef> byTicker = Map.of();
	private volatile Map<String, CompanyRef> byRoot = Map.of();
	/** idioma -> título do artigo -> resumo (carga diária, em lote). */
	private volatile Map<String, Map<String, CompanySummary>> summaries = Map.of();
	private volatile Map<String, Listed> listed = Map.of();
	private volatile Map<String, FundFacts> fiis = Map.of();
	private volatile Map<String, String> etfNames = Map.of();
	/** Raiz do ETF -> lista da B3 em que ele está (ETF, ETF-RF, ETF-CRIPTO ou ETF-FII). */
	private volatile Map<String, String> etfTypes = Map.of();
	/** FIIs da lista da B3: o nome serve quando o informe da CVM não liga o fundo ao código. */
	private volatile Map<String, String> fiiNames = Map.of();
	private volatile Map<String, FundFacts> fiisByName = Map.of();
	private volatile Map<String, FundFacts> etfFacts = Map.of();

	private final ConcurrentHashMap<String, Lazy<CompanyDetail>> details = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<String, Lazy<CompanyRef>> named = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<String, Lazy<CompanySummary>> lazySummaries = new ConcurrentHashMap<>();

	/** Raízes em que alguma fonte falhou nesta carga (diferente de a fonte não ter nada). */
	private final Set<String> missed = ConcurrentHashMap.newKeySet();
	private final AtomicInteger b3Failures = new AtomicInteger();
	private final AtomicInteger wikiFailures = new AtomicInteger();

	public ProfileService(ProfileSource wiki, ListingSource listing, FundSource funds, MarketService market, Clock clock) {
		this.wiki = wiki;
		this.listing = listing;
		this.funds = funds;
		this.market = market;
		this.clock = clock;
	}

	public void reload() {
		b3Failures.set(0);
		wikiFailures.set(0);
		missed.clear();
		// Cada fonte por conta própria: uma fora do ar não impede as outras.
		step("Wikidata/Wikipedia", this::reloadWiki);
		step("B3 listings", () -> {
			Map<String, Listed> l = listing.listed();
			if (!l.isEmpty()) listed = Map.copyOf(l);
		});
		step("B3 ETF lists", () -> {
			Map<String, String> names = new HashMap<>(), types = new HashMap<>();
			for (String type : ETF_LISTS) {
				listing.funds(type).forEach((root, name) -> {
					if (names.putIfAbsent(root, name) == null) types.put(root, type);
				});
			}
			if (!names.isEmpty()) {
				etfNames = Map.copyOf(names);
				etfTypes = Map.copyOf(types);
			}
		});
		step("B3 FII list", () -> {
			Map<String, String> f = listing.funds("FII");
			if (!f.isEmpty()) fiiNames = Map.copyOf(f);
		});
		step("CVM FII reports", () -> {
			Map<String, FundFacts> f = funds.fiis();
			if (f.isEmpty()) return;
			fiis = Map.copyOf(f);
			Map<String, FundFacts> byName = new HashMap<>();
			f.values().forEach(x -> byName.putIfAbsent(Names.key(x.name()), x));
			byName.remove("");
			fiisByName = Map.copyOf(byName);
		});
		step("CVM fund register", () -> {
			Map<String, FundFacts> e = funds.etfs();
			if (!e.isEmpty()) etfFacts = Map.copyOf(e);
		});
		log.info("Profiles ready: {} tickers in Wikidata, {} B3 issuers, {} FIIs in the CVM, {} FIIs and {} ETFs at B3.",
				byTicker.size(), listed.size(), fiis.size(), fiiNames.size(), etfNames.size());
	}

	private static void step(String name, Runnable r) {
		try {
			r.run();
		} catch (RuntimeException e) {
			log.warn("{} reload failed; keeping the previous data: {}", name, e.toString());
		}
	}

	private void reloadWiki() {
		Map<String, CompanyRef> loaded = wiki.companies();
		if (loaded.isEmpty()) return;
		Map<String, Map<String, CompanySummary>> next = new HashMap<>();
		for (String lang : LANGS) {
			Set<String> titles = new TreeSet<>();
			for (CompanyRef ref : loaded.values()) {
				String t = ref.titles().get(lang);
				if (t != null) titles.add(t);
			}
			// O que veio agora vale; o que falhou de baixar fica como estava.
			Map<String, CompanySummary> merged = new HashMap<>(summaries.getOrDefault(lang, Map.of()));
			merged.putAll(wiki.summaries(lang, titles));
			merged.keySet().retainAll(titles);
			next.put(lang, Map.copyOf(merged));
		}
		byTicker = Map.copyOf(loaded);
		byRoot = roots(loaded);
		summaries = Map.copyOf(next);
	}

	/**
	 * Raiz do código (as 4 letras) -> empresa, só quando a raiz leva a uma única empresa.
	 * Assim ITUB3 encontra o Itaú mesmo que a Wikidata só liste ITUB4.
	 */
	static Map<String, CompanyRef> roots(Map<String, CompanyRef> companies) {
		Map<String, CompanyRef> out = new HashMap<>();
		Set<String> ambiguous = new HashSet<>();
		companies.forEach((ticker, ref) -> {
			if (ticker.length() < 5) return;
			String root = ticker.substring(0, 4);
			CompanyRef seen = out.putIfAbsent(root, ref);
			if (seen != null && !seen.id().equals(ref.id())) ambiguous.add(root);
		});
		ambiguous.forEach(out::remove);
		return Map.copyOf(out);
	}

	/** Alguma fonte não respondeu sobre este ativo agora? Então o perfil já gravado pode ser melhor que o novo. */
	public boolean lookupFailed(String ticker) {
		return ticker.length() >= 5 && missed.contains(ticker.substring(0, 4));
	}

	/**
	 * Acha a empresa de cada ativo e baixa os textos que faltam em lotes de 20, e não um a um: são centenas de BDRs.
	 * Vale para todos, dentro ou fora do mapa.
	 */
	public void prepare(List<Asset> assets) {
		Map<String, Set<String>> missing = new HashMap<>();
		for (Asset a : assets) {
			boolean bdr = "bdr".equals(a.category());
			if (a.ticker().length() < 5 || !bdr && !"stock".equals(a.category())) continue;
			CompanyRef ref = refOf(a.ticker(), bdr);
			if (ref == null) continue;
			ref.titles().forEach((lang, title) -> {
				if (!summaries.getOrDefault(lang, Map.of()).containsKey(title)) missing.computeIfAbsent(lang, k -> new TreeSet<>()).add(title);
			});
		}
		Map<String, Map<String, CompanySummary>> next = new HashMap<>(summaries);
		missing.forEach((lang, titles) -> {
			Map<String, CompanySummary> merged = new HashMap<>(next.getOrDefault(lang, Map.of()));
			merged.putAll(wiki.summaries(lang, titles));
			next.put(lang, Map.copyOf(merged));
		});
		summaries = Map.copyOf(next);
	}

	/**
	 * Todas as fontes em lote carregaram? Sem isso, um perfil sairia mais pobre que o da véspera:
	 * melhor manter os arquivos que já existem.
	 */
	public boolean complete() {
		return !byTicker.isEmpty() && !listed.isEmpty() && !fiis.isEmpty() && !fiiNames.isEmpty() && !etfNames.isEmpty();
	}

	public Optional<Profile> profileOf(String ticker, String lang) {
		String category = market.current().flatMap(s -> s.assets().stream().filter(a -> a.ticker().equals(ticker)).findFirst())
				.map(Asset::category).orElse(null);
		if (category == null || ticker.length() < 5) return Optional.empty();
		return switch (category) {
			case "stock" -> company(ticker, lang, false);
			case "bdr" -> company(ticker, lang, true);
			case "fii" -> fii(ticker);
			case "etf" -> etf(ticker);
			default -> Optional.empty();
		};
	}

	private Optional<Profile> company(String ticker, String lang, boolean bdr) {
		String root = ticker.substring(0, 4);
		Listed l = listed.get(root);
		boolean fund = bdr && isFund(ticker, l);
		CompanyRef ref = refOf(ticker, bdr);
		Optional<Lang> text = ref == null ? Optional.empty() : summaryOf(ref, lang);
		CompanyDetail d = !bdr && l != null ? detailOf(root, l.codeCvm()) : null;
		Facts facts = new Facts(l == null ? null : Names.display(l.name()), ref == null ? null : ref.founded(),
				ref != null && ref.website() != null ? ref.website() : d == null ? null : d.website(),
				d == null ? null : d.activity(), d == null ? null : d.industry(), d == null ? null : d.listing(),
				null, null, null, null, null, null, null, null, bdr);
		String kind = fund ? "bdr-etf" : bdr ? "bdr" : "company";
		// Há artigo, mas o texto não veio: foi falha, não falta.
		if (text.isEmpty() && ref != null && order(lang).stream().anyMatch(ref.titles()::containsKey)) missed.add(root);
		CompanySummary own = text.isEmpty() && facts.activity() == null ? OwnTexts.of(root, lang) : null;
		if (own != null) return Optional.of(new Profile(ticker, kind, "site", lang, own.text(), own.url(), facts));
		String translated = Translations.of(root, lang);
		if (text.isPresent()) {
			Lang t = text.get();
			// O artigo no idioma da pessoa vale mais; sem ele, a nossa versão do artigo que existe.
			boolean ours = !t.lang.equals(lang) && translated != null;
			return Optional.of(new Profile(ticker, kind, "wikipedia", ours ? lang : t.lang, ours ? translated : t.summary.text(), t.summary.url(), facts));
		}
		// A atividade da B3 só existe em português: nos outros idiomas, o texto é a nossa versão dela.
		boolean ours = facts.activity() != null && !"pt".equals(lang) && translated != null;
		return Optional.of(new Profile(ticker, kind, "b3", ours ? lang : null, ours ? translated : null, B3_URL, facts));
	}

	/** Na B3, BDR com final 39 é de fundo de índice, mesmo quando o cadastro não diz. */
	private static boolean isFund(String ticker, Listed l) {
		return ticker.endsWith("39") || l != null && l.etf();
	}

	private CompanyRef refOf(String ticker, boolean bdr) {
		String root = ticker.substring(0, 4);
		Listed l = listed.get(root);
		CompanyRef ref = byTicker.get(ticker);
		if (ref == null) ref = byRoot.get(root);
		if (ref == null && l != null && !(bdr && isFund(ticker, l))) ref = findByName(l, bdr);
		return ref;
	}

	/** Marcas mais conhecidas que o nome da empresa, pela raiz do código. */
	private static final Map<String, String> BRANDS = Map.of("GOGL", "Google YouTube", "M1TA", "Facebook Instagram WhatsApp");

	/**
	 * Como as pessoas chamam a empresa, para a busca: os títulos dos artigos ("Banco do Brasil", "Nubank") e marcas.
	 * O que já está no nome fica de fora; nulo quando não há nada a acrescentar.
	 */
	public String akaOf(Asset a, String shownName) {
		boolean bdr = "bdr".equals(a.category());
		if (a.ticker().length() < 5 || !bdr && !"stock".equals(a.category())) return null;
		CompanyRef ref = refOf(a.ticker(), bdr);
		Set<String> names = new LinkedHashSet<>();
		if (ref != null) for (String lang : FALLBACK) {
			String title = ref.titles().get(lang);
			if (title != null) names.add(title.replaceAll("\\s*\\([^)]*\\)$", ""));
		}
		String brand = BRANDS.get(a.ticker().substring(0, 4));
		if (brand != null) names.add(brand);
		names.removeIf(n -> Names.key(n).isEmpty() || Names.key(shownName).contains(Names.key(n)));
		return names.isEmpty() ? null : String.join(" ", names);
	}

	private Optional<Profile> fii(String ticker) {
		String root = ticker.substring(0, 4);
		FundFacts f = fiis.get(root);
		String listedName = fiiNames.get(root);
		// O ISIN não ligou o fundo ao código: tenta pelo nome que a B3 usa.
		if (f == null && listedName != null) f = fiisByName.get(Names.key(listedName));
		if (f != null) return Optional.of(new Profile(ticker, "fii", "cvm", null, null, CVM_FII_URL, fundFacts(f, f.name())));
		// Fora do informe da CVM: o nome da lista da B3, ou só o texto geral de FII se nem lá estiver.
		FundFacts none = new FundFacts(null, null, null, null, null, null, null, null, null);
		return Optional.of(new Profile(ticker, "fii", "b3", null, null, B3_FUNDS_URL, fundFacts(none, Names.display(listedName))));
	}

	private Optional<Profile> etf(String ticker) {
		String name = etfNames.get(ticker.substring(0, 4));
		// ETF recém-listado, ainda fora das listas da B3: só o texto geral de fundo de índice, sem dizer de quê.
		if (name == null) return Optional.of(new Profile(ticker, "etf", "b3", null, null, B3_FUNDS_URL,
				fundFacts(new FundFacts(null, null, null, null, null, null, null, null, null), null)));
		FundFacts f = etfFacts.get(Names.key(name));
		FundFacts base = f != null ? f : new FundFacts(null, null, null, null, null, null, null, null, null);
		// Para ETF, o "segmento" é a lista da B3 em que ele está: a interface escolhe o texto por ela.
		base = new FundFacts(base.name(), etfTypes.getOrDefault(ticker.substring(0, 4), "ETF"), base.mandate(), base.management(),
				base.administrator(), base.manager(), base.since(), base.netWorth(), base.holders());
		return Optional.of(new Profile(ticker, "etf", f != null ? "cvm" : "b3", null, null, f != null ? CVM_FUNDS_URL : B3_FUNDS_URL,
				fundFacts(base, Names.display(name))));
	}

	private static Facts fundFacts(FundFacts f, String name) {
		return new Facts(name, null, null, null, null, null, f.segment(), f.mandate(), f.management(), f.administrator(),
				f.manager(), f.since(), f.netWorth(), f.holders(), false);
	}

	private record Lang(String lang, CompanySummary summary) {
	}

	private static Set<String> order(String lang) {
		Set<String> order = new LinkedHashSet<>(List.of(lang));
		order.addAll(FALLBACK);
		return order;
	}

	/** Resumo no idioma pedido; sem ele, em português, depois em inglês e por fim em espanhol. */
	private Optional<Lang> summaryOf(CompanyRef ref, String lang) {
		for (String l : order(lang)) {
			String title = ref.titles().get(l);
			if (title == null) continue;
			CompanySummary s = summaries.getOrDefault(l, Map.of()).get(title);
			if (s == null) s = lazy(lazySummaries, l + ":" + title, () -> Optional.ofNullable(wiki.summaries(l, List.of(title)).get(title)));
			if (s != null) return Optional.of(new Lang(l, s));
		}
		return Optional.empty();
	}

	private CompanyRef findByName(Listed l, boolean bdr) {
		return lazy(named, l.root(), () -> guarded(l.root(), "Wikidata", wikiFailures, () -> {
			Optional<CompanyRef> r = wiki.findByName(l.name(), bdr ? "en" : "pt", !bdr);
			// O nome de pregão acha o que o nome oficial não acha. Nos BDRs ele é só uma sigla ("GDS"), que é de muita coisa.
			if (!bdr && r.isEmpty() && l.tradingName() != null && !Names.key(l.tradingName()).equals(Names.key(l.name()))) {
				r = wiki.findByName(l.tradingName(), bdr ? "en" : "pt", !bdr);
			}
			return r;
		}));
	}

	private CompanyDetail detailOf(String root, String codeCvm) {
		return lazy(details, codeCvm, () -> guarded(root, "B3", b3Failures, () -> listing.detail(codeCvm)));
	}

	/** Faz o pedido, anota de quem ele falhou e, depois de muitas falhas seguidas, nem tenta mais nesta carga. */
	private <T> Optional<T> guarded(String root, String source, AtomicInteger failures, Fetch<T> fetch) {
		try {
			if (failures.get() >= MAX_FAILURES) throw new IllegalStateException(source + " is not answering");
			Optional<T> r = fetch.get();
			failures.set(0);
			return r;
		} catch (RuntimeException e) {
			if (failures.get() < MAX_FAILURES) failures.incrementAndGet();
			missed.add(root);
			throw e;
		}
	}

	interface Fetch<T> {
		Optional<T> get();
	}

	/**
	 * Busca sob demanda com memória. Achou: guarda de vez. Não existe: guarda por algumas horas.
	 * Falhou: não guarda nada, para a próxima pessoa tentar de novo.
	 */
	private <T> T lazy(ConcurrentHashMap<String, Lazy<T>> cache, String key, Fetch<T> fetch) {
		Lazy<T> c = cache.get(key);
		if (c != null && (c.value().isPresent() || c.at().plus(MISS_TTL).isAfter(clock.instant()))) return c.value().orElse(null);
		try {
			Optional<T> v = fetch.get();
			if (cache.size() < MAX_LAZY) cache.put(key, new Lazy<>(v, clock.instant()));
			return v.orElse(null);
		} catch (RuntimeException e) {
			log.warn("Lookup failed for {}: {}", key, e.toString());
			return null;
		}
	}
}
