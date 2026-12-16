package br.dev.mosaico.market;

/**
 * Fatos que a interface mostra junto do resumo e usa para escrever o texto quando não há artigo.
 * Campos nulos não aparecem. Os textos (atividade, segmento, gestão…) vêm em português da fonte oficial.
 */
public record Facts(
		String name,           // nome oficial
		Integer founded,       // ano de fundação (Wikidata)
		String website,        // só https
		String activity,       // atividade principal (B3)
		String industry,       // classificação setorial (B3)
		String listing,        // segmento de listagem (B3), ex.: NOVO MERCADO
		String segment,        // FII: segmento de atuação (CVM)
		String mandate,        // FII: mandato (CVM)
		String management,     // FII: tipo de gestão (CVM)
		String administrator,  // fundos: administrador
		String manager,        // ETF: gestor
		Integer since,         // fundos: ano de início
		Double netWorth,       // fundos: patrimônio líquido, em R$
		Long holders,          // FII: número de cotistas
		boolean bdr) {         // emissor estrangeiro (BDR)

	static Facts empty() {
		return new Facts(null, null, null, null, null, null, null, null, null, null, null, null, null, null, false);
	}
}
