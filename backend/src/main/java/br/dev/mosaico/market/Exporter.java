package br.dev.mosaico.market;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Gera o site estático: roda uma vez, grava os arquivos e termina. Não há servidor.
 *
 * <pre>
 * data/market.json                 mercado (sempre)
 * data/profile/TICKER.LANG.json    "Sobre" de cada ativo em pt, en e es (só em `parts=all`)
 * data/names.json                  nome oficial e apelidos de busca (só em `parts=all`; o pregão reaproveita)
 * logos/TICKER.svg                 logos (os que faltam; em `parts=all`, todos de novo)
 * </pre>
 *
 * `parts=market` é a atualização do pregão: só preços. Ela reaproveita perfis e logos já gerados
 * (no GitHub Actions, eles voltam do cache). Se o mercado não carregar, a execução falha e o site anterior fica no ar.
 */
@Component
@ConditionalOnProperty(name = "mosaico.export.dir")
class Exporter implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(Exporter.class);
	static final List<String> LANGS = ProfileService.LANGS;
	private static final int MAX_LOGO_BYTES = 256 * 1024;
	/** O código vira nome de arquivo: só o formato da B3, para nada ser gravado fora da pasta do site. */
	static final Pattern TICKER = Pattern.compile("^[A-Z0-9]{4,8}$");
	/** SVG de terceiros: nada que execute código ao abrir o arquivo direto. */
	private static final Pattern UNSAFE_SVG = Pattern.compile(
			"<script|javascript:|<foreignobject|<iframe|<embed|<object|\\son[a-z]+\\s*=|<!entity"
					// Link só para dentro do próprio arquivo (#id) ou imagem embutida; nada externo.
					+ "|href\\s*=\\s*[\"']\\s*(?!#|data:image/(?:png|jpe?g|gif|webp);)");

	/** O que o site lê como mercado: o mesmo formato que a tela sempre leu. */
	public record MarketFile(Instant updatedAt, int count, String rankBasis, List<Asset> assets) {
	}

	/**
	 * O que o mapa precisa para aparecer, umas quatro vezes menor que o arquivo completo: só os ativos que podem entrar nele,
	 * mais quantos existem em cada tipo. A tela abre com este e busca o completo em seguida (tabela, busca e resumo do dia).
	 */
	public record MapFile(Instant updatedAt, int count, Map<String, Integer> totals, List<Asset> assets) {
	}

	/** Nome e apelidos de busca de um ativo. */
	record Named(String name, String aka) {
	}

	private final MarketService market;
	private final LiquidityService liquidity;
	private final LogoService logos;
	private final ProfileService profiles;
	private final ObjectMapper json;
	private final Path out;
	private final boolean all;
	private final String report;

	Exporter(MarketService market, LiquidityService liquidity, LogoService logos, ProfileService profiles, ObjectMapper json,
			@Value("${mosaico.export.dir}") String dir, @Value("${mosaico.export.parts:all}") String parts,
			@Value("${mosaico.export.report:}") String report) {
		this.market = market;
		this.liquidity = liquidity;
		this.logos = logos;
		this.profiles = profiles;
		this.json = json;
		this.out = Path.of(dir);
		this.report = report;
		this.all = !"market".equalsIgnoreCase(parts.trim());
	}

	@Override
	public void run(ApplicationArguments args) {
		liquidity.reload();
		market.refresh();
		var snapshot = market.current().orElseThrow(() -> new IllegalStateException(
				"Market did not load: nothing is written, the published site stays as it was."));

		List<Asset> valid = snapshot.assets().stream().filter(a -> TICKER.matcher(a.ticker()).matches()).toList();
		if (valid.size() < snapshot.assets().size()) {
			log.warn("{} assets with a malformed code were left out.", snapshot.assets().size() - valid.size());
		}
		Set<String> withLogo = exportLogos(valid);
		if (all) exportProfiles(valid);
		Map<String, Named> names = readNames();
		List<Asset> assets = valid.stream().map(a -> {
			Named n = names.get(a.ticker());
			return (n == null ? a : a.withNames(n.name(), n.aka())).withLogo(withLogo.contains(a.ticker()));
		}).toList();
		Map<String, Integer> totals = new TreeMap<>();
		for (Asset a : assets) totals.merge(a.category(), 1, Integer::sum);
		write(out.resolve("data/map.json"), new MapFile(snapshot.updatedAt(), assets.size(), totals,
				assets.stream().filter(a -> a.liquid() && a.hasLogo()).toList()));
		write(out.resolve("data/market.json"), new MarketFile(snapshot.updatedAt(), assets.size(), market.rankBasis(), assets));
		log.info("Market written: {} assets, {} with a logo.", assets.size(), withLogo.size());
	}

	/** Grava os logos e devolve os ativos que têm um. Um logo já gravado vale enquanto não houver um novo. */
	private Set<String> exportLogos(List<Asset> assets) {
		Path dir = out.resolve("logos");
		Set<String> found = new HashSet<>();
		int fetched = 0, refused = 0;
		for (Asset a : assets) {
			Path file = dir.resolve(a.ticker() + ".svg");
			boolean kept = Files.isRegularFile(file);
			// No pregão só se busca o que falta e a lista diz existir; na carga completa, todos, inclusive os que
			// a lista diz não ter (muitos têm).
			if (kept && !all) {
				found.add(a.ticker());
				continue;
			}
			if (!all && !a.hasLogo()) continue;
			Optional<byte[]> svg = logos.logoOf(a.ticker());
			if (svg.isPresent() && safe(svg.get())) {
				writeBytes(file, svg.get());
				found.add(a.ticker());
				fetched++;
			} else {
				if (svg.isPresent()) refused++;
				if (kept) found.add(a.ticker()); // a busca falhou agora: fica o de antes
			}
		}
		log.info("Logos: {} downloaded, {} refused as unsafe, {} in total.", fetched, refused, found.size());
		return found;
	}

	static boolean safe(byte[] svg) {
		if (svg.length == 0 || svg.length > MAX_LOGO_BYTES) return false;
		String text = new String(svg, StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
		return text.contains("<svg") && !UNSAFE_SVG.matcher(text).find();
	}

	private void exportProfiles(List<Asset> assets) {
		profiles.reload();
		if (!profiles.complete()) {
			// Uma fonte fora do ar deixaria os perfis mais pobres que os da véspera: ficam os que já existem.
			log.warn("Some profile source did not load: keeping the profiles already published.");
			return;
		}
		profiles.prepare(assets);
		Path dir = out.resolve("data/profile");
		Coverage coverage = new Coverage();
		int written = 0;
		Map<String, Named> names = new TreeMap<>();
		for (Asset a : assets) {
			String official = null;
			for (String lang : LANGS) {
				var p = profiles.profileOf(a.ticker(), lang);
				Path file = dir.resolve(a.ticker() + "." + lang + ".json");
				if (p.isPresent()) {
					// Uma fonte falhou agora e o perfil sairia mais pobre: fica o que já existe.
					boolean keep = profiles.lookupFailed(a.ticker()) && hasText(file) && !hasText(p.get());
					if (!keep) write(file, p.get());
					if (lang.equals("pt")) coverage.add(a, p.get().kind(), keep || hasText(p.get()));
					// Sem `lang`, o texto é a atividade da B3, que só existe em português.
					if (!keep && hasText(p.get())) coverage.addLanguage(a, p.get().kind(), lang, p.get().lang() == null ? "pt" : p.get().lang());
					if (p.get().facts() != null) official = p.get().facts().name();
					written++;
				} else {
					delete(file);
				}
			}
			// A lista de preços traz só o código no nome de quase todo BDR: vale o nome da B3.
			String name = a.name().equals(a.ticker()) && official != null && !official.isBlank() ? official : a.name();
			String aka = profiles.akaOf(a, name);
			if (aka != null || !name.equals(a.name())) names.put(a.ticker(), new Named(name, aka));
		}
		write(namesFile(), names);
		log.info("Profiles written: {} files.", written);
		log.info("About coverage: {}", coverage.headline());
		if (report.isBlank()) return;
		try {
			writeBytes(Path.of(report).toAbsolutePath(), coverage.markdown().getBytes(StandardCharsets.UTF_8));
		} catch (UncheckedIOException e) {
			log.warn("Coverage report was not written: {}", e.toString()); // é só um aviso: não pode parar a publicação
		}
	}

	/** O perfil descreve a empresa, ou a tela vai mostrar só a frase geral do tipo? */
	private static boolean hasText(ProfileService.Profile p) {
		return p.summary() != null || p.facts() != null && p.facts().activity() != null;
	}

	private boolean hasText(Path file) {
		if (!Files.isRegularFile(file)) return false;
		try {
			return hasText(json.readValue(file.toFile(), ProfileService.Profile.class));
		} catch (JacksonException e) {
			return false;
		}
	}

	private Path namesFile() {
		return out.resolve("data/names.json");
	}

	private Map<String, Named> readNames() {
		if (!Files.isRegularFile(namesFile())) return Map.of();
		try {
			return json.readValue(namesFile().toFile(), new TypeReference<Map<String, Named>>() {
			});
		} catch (JacksonException e) {
			log.warn("Names file is unreadable; using the names from the price list: {}", e.toString());
			return Map.of();
		}
	}

	private void write(Path file, Object value) {
		writeBytes(file, json.writeValueAsBytes(value));
	}

	/** Grava num arquivo temporário e troca: quem lê nunca pega um arquivo pela metade. */
	private static void writeBytes(Path file, byte[] bytes) {
		try {
			Files.createDirectories(file.getParent());
			Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
			Files.write(tmp, bytes);
			Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static void delete(Path file) {
		try {
			Files.deleteIfExists(file);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}
