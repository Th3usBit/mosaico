package br.dev.mosaico;

import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import br.dev.mosaico.market.MarketService;

@SpringBootTest(properties = { "mosaico.source=fixture", "mosaico.refresh=PT1H" })
class MosaicoApiApplicationTests {

	@Autowired
	MarketService service;

	@Test
	void startsWithFixtureDataAndLoadsTheMarket() {
		service.refresh();
		assertTrue(service.current().orElseThrow().count() > 300);
	}
}
