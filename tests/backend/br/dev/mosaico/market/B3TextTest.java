package br.dev.mosaico.market;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** Textos reais da ficha da B3, com os defeitos com que eles chegam. */
class B3TextTest {

	@Test
	void fixesTyposAbbreviationsAndCapitals() {
		assertEquals("Execução de obras de construção pesada junto a órgãos públicos e iniciativa privada.",
				B3Text.activity("Execução de obras de construção pesada junto à órgãos púbicos e iniciativa privada."));
		assertEquals("Comércio Varejista de Vestuário e Bazar.", B3Text.activity("Comércio Varejista de Vesturio e Bazar"));
		assertEquals("Indústria metalúrgica - fabricação de fechaduras para construção civil.",
				B3Text.activity("INDUSTRIA METALÚRGICA - FAB. DE FECHADURAS P/CONSTRUÇÃO CIVIL"));
		assertEquals("Exploração de serviços públicos de abastecimento de água, de coleta, remoção de resíduos.",
				B3Text.activity("EXPLORAÇÃO DE SERVIÇOS PÚBLICOS DE ABASTECIMENTO DE ÁGUA. DE COLETA. REMOÇÃO DE RESÍDUOS."));
		assertEquals("Industrialização de madeiras; Participação em outras sociedades.",
				B3Text.activity("Industrialização de madeiras;Partic. em outras sociedades"));
		assertEquals("Metalurgia do cobre e suas ligas.", B3Text.activity("Metalurgia do cobre e suas ligas"), "texto certo não muda");
	}

	@Test
	void aTextCutByB3EndsWithAnEllipsisOrWithTheWholeWord() {
		String long_ = "x".repeat(150) + " setores químico. petrolífero. petroquímico. criogenia. alimentíci";
		assertTrue(B3Text.activity(long_).endsWith("petroquímico, criogenia, alimentício."));
		assertTrue(B3Text.activity("y".repeat(190) + " de serviç").endsWith(" de serviç…"), "não finge que a frase acabou");
		assertTrue(B3Text.activity("y".repeat(190) + " de serviços.").endsWith(" de serviços."));
	}

	@Test
	void sectorsLoseAbbreviationsAndRepeatedLevels() {
		assertEquals("Saúde / Serviços Médicos, Hospitalares, Análises e Diagnósticos",
				B3Text.industry("Saúde / Serv.Méd.Hospit..Análises e Diagnósticos / Serv.Méd.Hospit..Análises e Diagnósticos"));
		assertEquals("Bens Industriais / Máquinas e Equipamentos / Motores, Compressores e Outros",
				B3Text.industry("Bens Industriais / Máquinas e Equipamentos / Motores . Compressores e Outros"));
		assertEquals("Petróleo, Gás e Biocombustíveis", B3Text.industry("Petróleo. Gás e Biocombustíveis / Petróleo. Gás e Biocombustíveis"));
		assertEquals("NÍVEL 1", B3Text.listing("BOVESPA NIVEL 1"));
		assertEquals("NOVO MERCADO", B3Text.listing("NOVO MERCADO"));
	}
}
