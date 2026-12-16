package br.dev.mosaico.market;

/**
 * Dados públicos de um fundo listado (CVM e B3). Campos podem ser nulos.
 * `since` é o ano de início; `netWorth` é o patrimônio líquido em R$.
 */
public record FundFacts(String name, String segment, String mandate, String management, String administrator,
		String manager, Integer since, Double netWorth, Long holders) {
}
