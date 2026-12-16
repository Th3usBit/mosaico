package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Casos reais, tirados dos artigos dos ativos do mapa. */
class WikiTextTest {

	@ParameterizedTest
	@CsvSource(delimiter = '|', quoteCharacter = '"', value = {
			"Magazine Luiza (B3: 22470, MGLU3~) é|Magazine Luiza é",
			"TIM Brasil (B3: TIMS3~~NYSE~TIMB) é|TIM Brasil é",
			"Positivo (B3: POSI3~~anteriormente Positivo Informática) é|Positivo (anteriormente Positivo Informática) é",
			"Apple (NASDAQ: AAPL; anteriormente Apple Computer) é|Apple (anteriormente Apple Computer) é",
			"Embraer (B3: EMBR3~, NYSE: EMBJ) é|Embraer é",
			"Santander (SANB3, SANB4, SANB11) é|Santander é",
			"ENEVA (antes: MPX Energia S.A., Bovespa MPXE3; MPXE99) es|ENEVA (antes: MPX Energia S.A.) es",
			"Visa (pronúncia em inglês: /ˈviːzə, ˈviːsə/) é|Visa é",
			"Petrobras (Portuguese pronunciation: [ˌpɛtɾoˈbɾas, pet-]), is|Petrobras, is",
			"AXIA (previously known as Eletrobras, Portuguese pronunciation: [eˌlɛ]) is|AXIA (previously known as Eletrobras) is",
			"Qualcomm Incorporated () is|Qualcomm Incorporated is",
			"Cisco (, SISS-koh), is|Cisco, is",
			"Adobe Inc. (  ə-DOH-bee), formerly|Adobe Inc., formerly",
			"Moderna, Inc. ( mə-DUR-nə) (founded as ModeRNA) is|Moderna, Inc. (founded as ModeRNA) is",
			"Booking Holdings , anteriormente|Booking Holdings, anteriormente",
			"Fundada pela Alfa S.A.. Hoje|Fundada pela Alfa S.A. Hoje",
			"Este artigo é sobre a empresa. Para o documento, veja Visto.~~Visa Inc. é|Visa Inc. é",
			"Para o conglomerado, veja Hyundai Group.~~A SK Hynix é|A SK Hynix é",
	})
	void removesLeftovers(String raw, String clean) {
		assertEquals(clean, WikiText.clean(raw.replace('~', '\n')));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', quoteCharacter = '"', value = {
			"negociada em São Paulo (B3) e em Nova York (NYSE).",
			"cresceu muito (1994, 2001) e vende por atacado (B2B, B2C).",
			"o Banco do Brasil (BB) é... um banco",
			"fica no Rio (daí o nome, que também lembra os três estados).",
			"Para crescer, a empresa comprou outra.",
	})
	void keepsInformation(String text) {
		assertEquals(text, WikiText.clean(text));
	}
}
