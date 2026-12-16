package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** A aplicação inteira, com os dados de exemplo, gera o site estático completo ao subir. */
@SpringBootTest(properties = "mosaico.source=fixture")
class ExportFixtureTest {

	@TempDir
	static Path site;

	@DynamicPropertySource
	static void exportDir(DynamicPropertyRegistry r) {
		r.add("mosaico.export.dir", () -> site.toString());
	}

	private final JsonMapper json = JsonMapper.builder().build();

	@Test
	void writesTheMarketLogosAndProfilesInEveryLanguage() throws Exception {
		JsonNode m = json.readTree(site.resolve("data/market.json").toFile());
		assertTrue(m.path("count").asInt() > 300);
		assertEquals(m.path("count").asInt(), m.path("assets").size());
		assertTrue(m.path("updatedAt").asString().matches("\\d{4}-\\d{2}-\\d{2}T.*Z"), m.path("updatedAt").asString());

		JsonNode petr = null;
		for (JsonNode a : m.path("assets")) if (a.path("ticker").asString().equals("PETR4")) petr = a;
		assertNotNull(petr);
		assertTrue(petr.path("hasLogo").asBoolean());
		assertTrue(Files.isRegularFile(site.resolve("logos/PETR4.svg")));

		for (String lang : ProfileService.LANGS) {
			JsonNode p = json.readTree(site.resolve("data/profile/PETR4." + lang + ".json").toFile());
			assertEquals("PETR4", p.path("ticker").asString());
			assertEquals("company", p.path("kind").asString());
			assertTrue(p.path("facts").isObject());
		}
		assertEquals("fii", json.readTree(site.resolve("data/profile/MXRF11.pt.json").toFile()).path("kind").asString());
		try (var files = Files.walk(site)) {
			assertTrue(files.noneMatch(f -> f.toString().endsWith(".tmp")));
		}
	}
}
