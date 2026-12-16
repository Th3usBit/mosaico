package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** O exportador sem o Spring: atualização do pregão, falha da origem e a checagem dos logos. */
class ExporterTest {

	private final JsonMapper json = JsonMapper.builder().build();

	private static RawStock stock(String ticker, String logo) {
		return new RawStock(ticker, "Empresa " + ticker, 10.0, 1.0, 1000.0, null, null, "stock", "stock", logo);
	}

	/** 60 ativos (acima do mínimo); AAAA3 tem logo já gravado, BBBB3 tem logo na origem e CCCC3 não tem. */
	private static List<RawStock> market() {
		List<RawStock> out = new ArrayList<>(List.of(stock("AAAA3", "https://x/BRAPI.svg"), stock("BBBB3", "https://x/BBBB3.svg"),
				stock("CCCC3", "https://x/BRAPI.svg"), stock("../ETC", null)));
		for (int i = 0; i < 60; i++) out.add(stock(String.format("Z%03d3", i), "https://x/BRAPI.svg"));
		return out;
	}

	private Exporter exporter(Path dir, String parts, AssetSource source, LogoSource logos) {
		var liquidity = new LiquidityService(Map::of, e -> { });
		return new Exporter(new MarketService(source, Clock.systemUTC(), liquidity), liquidity,
				new LogoService(logos, Clock.systemUTC()), null, json, dir.toString(), parts);
	}

	@Test
	void duringTheSessionOnlyPricesChangeAndSavedLogosAndProfilesAreKept(@TempDir Path dir) throws Exception {
		Files.createDirectories(dir.resolve("logos"));
		Files.writeString(dir.resolve("logos/AAAA3.svg"), "<svg>antigo</svg>");
		Files.createDirectories(dir.resolve("data/profile"));
		Files.writeString(dir.resolve("data/profile/AAAA3.pt.json"), "{\"perfil\":\"de ontem\"}");
		Files.writeString(dir.resolve("data/names.json"), "{\"BBBB3\":{\"name\":\"Empresa B\",\"aka\":\"Apelido\"}}");
		AtomicInteger asked = new AtomicInteger();
		LogoSource logos = t -> {
			asked.incrementAndGet();
			return t.equals("BBBB3") ? Optional.of("<svg>novo</svg>".getBytes()) : Optional.empty();
		};

		exporter(dir, "market", ExporterTest::market, logos).run(null);

		JsonNode m = json.readTree(dir.resolve("data/market.json").toFile());
		assertEquals(m.path("assets").size(), m.path("count").asInt());
		assertTrue(m.path("updatedAt").isString(), "data em texto ISO, como a tela lê");
		Map<String, Boolean> logo = new java.util.HashMap<>();
		for (JsonNode a : m.path("assets")) logo.put(a.path("ticker").asString(), a.path("hasLogo").asBoolean());
		for (JsonNode a : m.path("assets")) {
			if (a.path("ticker").asString().equals("BBBB3")) {
				assertEquals("Empresa B", a.path("name").asString(), "no pregão valem os nomes da carga do dia");
				assertEquals("Apelido", a.path("aka").asString());
			}
			if (a.path("ticker").asString().equals("AAAA3")) assertFalse(a.has("aka"), "sem apelido, o campo nem vai para o arquivo");
		}
		JsonNode map = json.readTree(dir.resolve("data/map.json").toFile());
		assertEquals(m.path("updatedAt"), map.path("updatedAt"));
		assertEquals(m.path("count"), map.path("count"));
		int counted = 0;
		for (JsonNode n : map.path("totals")) counted += n.asInt();
		assertEquals(m.path("count").asInt(), counted, "os totais por tipo contam todos, não só os do mapa");
		java.util.List<JsonNode> expected = new java.util.ArrayList<>();
		for (JsonNode a : m.path("assets")) if (a.path("liquid").asBoolean() && a.path("hasLogo").asBoolean()) expected.add(a);
		assertEquals(expected, map.path("assets").valueStream().toList(), "o arquivo do mapa traz só quem pode entrar nele");
		assertTrue(logo.get("AAAA3"), "o logo já gravado vale, mesmo que a lista diga que não");
		assertTrue(logo.get("BBBB3"), "o que faltava e a lista diz existir é buscado");
		assertFalse(logo.get("CCCC3"));
		assertFalse(logo.containsKey("../ETC"), "código fora do padrão não entra");
		assertEquals(1, asked.get(), "no pregão só se busca o logo que falta");
		assertEquals("<svg>antigo</svg>", Files.readString(dir.resolve("logos/AAAA3.svg")));
		assertTrue(Files.exists(dir.resolve("logos/BBBB3.svg")));
		assertEquals("{\"perfil\":\"de ontem\"}", Files.readString(dir.resolve("data/profile/AAAA3.pt.json")));
		try (var files = Files.walk(dir)) {
			assertTrue(files.noneMatch(f -> f.toString().endsWith(".tmp")), "nenhum arquivo pela metade");
			assertFalse(Files.exists(dir.getParent().resolve("ETC.svg")));
		}
	}

	@Test
	void ifTheMarketDoesNotLoadNothingIsWritten(@TempDir Path dir) {
		Exporter e = exporter(dir, "market", () -> List.of(stock("AAAA3", null)), t -> Optional.empty());
		assertThrows(IllegalStateException.class, () -> e.run(null));
		assertFalse(Files.exists(dir.resolve("data/market.json")));
	}

	@Test
	void aLogoThatFailsNowKeepsTheOneAlreadySaved(@TempDir Path dir) throws Exception {
		Files.createDirectories(dir.resolve("logos"));
		Files.writeString(dir.resolve("logos/AAAA3.svg"), "<svg>antigo</svg>");
		// Carga completa: busca todos de novo; a origem falha e o logo já gravado fica. Os perfis não carregam aqui,
		// então a parte dos perfis é pulada e nada é apagado.
		var profiles = new ProfileService(null, null, null, null, Clock.systemUTC()) {
			@Override
			public void reload() {
			}

			@Override
			public boolean complete() {
				return false;
			}
		};
		var liquidity = new LiquidityService(Map::of, e -> { });
		new Exporter(new MarketService(ExporterTest::market, Clock.systemUTC(), liquidity), liquidity,
				new LogoService(t -> Optional.empty(), Clock.systemUTC()), profiles, json, dir.toString(), "all").run(null);
		assertEquals("<svg>antigo</svg>", Files.readString(dir.resolve("logos/AAAA3.svg")));
	}

	@Test
	void svgLogosThatCouldRunCodeAreRefused() {
		assertTrue(Exporter.safe("<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>".getBytes()));
		assertTrue(Exporter.safe("<?xml version=\"1.0\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"x\"><svg/>".getBytes()),
				"a linha DOCTYPE do Illustrator é inofensiva");
		assertTrue(Exporter.safe("<svg><image href=\"data:image/png;base64,AAAA\"/><use xlink:href=\"#a\"/></svg>".getBytes()),
				"imagem embutida e link interno são seguros");
		for (String bad : List.of(
				"<svg><script>alert(1)</script></svg>",
				"<svg onload=\"alert(1)\"/>",
				"<svg><a href=\"javascript:alert(1)\">x</a></svg>",
				"<svg><foreignObject><iframe/></foreignObject></svg>",
				"<svg><image href=\"https://rastreador.example/x.png\"/></svg>",
				"<svg><use xlink:href=\"data:image/svg+xml;base64,AAAA\"/></svg>",
				"<!DOCTYPE svg [<!ENTITY x \"y\">]><svg/>",
				"não é svg")) {
			assertFalse(Exporter.safe(bad.getBytes(StandardCharsets.UTF_8)), bad);
		}
		assertFalse(Exporter.safe(new byte[300 * 1024]), "grande demais");
	}
}
