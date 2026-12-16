package br.dev.mosaico.market;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Wikipédia fixa para testes e para rodar sem internet.
 * PETR4/PETR3 têm resumo em pt, en e es; VALE3 só em português (a interface cai para o pt);
 * a Nvidia (BDR NVDC34) só é achada pelo nome. As demais ações ficam sem artigo e usam a ficha da B3.
 */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "fixture")
class FixtureProfileSource implements ProfileSource {

	private static final CompanyRef PETROBRAS = new CompanyRef("Q210047",
			Map.of("pt", "Petrobras", "en", "Petrobras", "es", "Petrobras"), 1953, "https://petrobras.com.br");
	private static final CompanyRef VALE = new CompanyRef("Q583268", Map.of("pt", "Vale S.A."), 1942, null);
	private static final CompanyRef NVIDIA = new CompanyRef("Q182477", Map.of("pt", "Nvidia", "en", "Nvidia"), 1993, "https://www.nvidia.com");

	private static final Map<String, String> TEXTS = Map.of(
			"pt:Petrobras", "Petróleo Brasileiro S.A. é uma empresa de capital aberto, cujo acionista majoritário é o Governo do Brasil.",
			"en:Petrobras", "Petróleo Brasileiro S.A. is a state-owned Brazilian multinational corporation in the petroleum industry.",
			"es:Petrobras", "Petróleo Brasileiro S.A. es una empresa estatal brasileña de energía.",
			"pt:Vale S.A.", "Vale S.A. é uma mineradora multinacional brasileira, uma das maiores operadoras de logística do país.",
			"pt:Nvidia", "Nvidia Corporation é uma empresa multinacional de tecnologia, conhecida por suas unidades de processamento gráfico.",
			"en:Nvidia", "Nvidia Corporation is an American technology company known for its graphics processing units.");

	@Override
	public Map<String, CompanyRef> companies() {
		return Map.of("PETR4", PETROBRAS, "PETR3", PETROBRAS, "VALE3", VALE);
	}

	@Override
	public Map<String, CompanySummary> summaries(String lang, Collection<String> titles) {
		Map<String, CompanySummary> out = new HashMap<>();
		for (String title : titles) {
			String text = TEXTS.get(lang + ":" + title);
			if (text != null) out.put(title, new CompanySummary(text, "https://" + lang + ".wikipedia.org/wiki/" + title.replace(' ', '_')));
		}
		return out;
	}

	@Override
	public Optional<CompanyRef> findByName(String name, String lang, boolean brazil) {
		return !brazil && Names.same(name, "Nvidia") ? Optional.of(NVIDIA) : Optional.empty();
	}
}
