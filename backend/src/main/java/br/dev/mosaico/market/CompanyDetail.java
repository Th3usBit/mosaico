package br.dev.mosaico.market;

/** Ficha da empresa na B3: atividade, classificação setorial, segmento de listagem e site. Campos podem ser nulos. */
public record CompanyDetail(String activity, String industry, String listing, String website) {
}
