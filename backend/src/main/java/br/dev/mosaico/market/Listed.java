package br.dev.mosaico.market;

/**
 * Um emissor listado na B3, pela raiz do código (as 4 letras): nome oficial, nome de pregão e CNPJ.
 * `bdr` marca os emissores estrangeiros (BDR); `etf` marca os BDRs de ETF estrangeiro.
 */
public record Listed(String root, String codeCvm, String name, String tradingName, String cnpj, boolean bdr, boolean etf) {
}
